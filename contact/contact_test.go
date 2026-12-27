package main

import (
	"bufio"
	"bytes"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/http/httptest"
	"net/mail"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type fakePost struct {
	closed bool
	err    error
	got    []message
}

func (f *fakePost) ready() bool { return !f.closed }
func (f *fakePost) send(m message, _ time.Time) error {
	if f.err == nil {
		f.got = append(f.got, m)
	}
	return f.err
}

type clock struct{ at time.Time }

func (c *clock) now() time.Time { return c.at }

func setup(post sender) (*desk, *clock, *bytes.Buffer) {
	c := &clock{time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)}
	log := &bytes.Buffer{}
	return newDesk(post, []byte("test key"), c.now, slog.New(slog.NewTextHandler(log, nil))), c, log
}

func call(d *desk, method, body string, headers map[string]string) (int, map[string]any) {
	r := httptest.NewRequest(method, "/contact", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-Visitor", "203.0.113.5")
	for name, value := range headers {
		r.Header.Set(name, value)
	}
	w := httptest.NewRecorder()
	d.routes().ServeHTTP(w, r)
	got := map[string]any{}
	_ = json.Unmarshal(w.Body.Bytes(), &got)
	return w.Code, got
}

func ticketFor(d *desk, c *clock) string {
	_, got := call(d, "GET", "", nil)
	c.at = c.at.Add(10 * time.Second)
	return got["ticket"].(string)
}

func letter(ticket string, change func(*message)) string {
	m := message{Name: "Ada", Email: "ada@example.com", Message: "Hello there", Ticket: ticket}
	if change != nil {
		change(&m)
	}
	raw, _ := json.Marshal(m)
	return string(raw)
}

func TestAMessageIsPassedOnAndNotLogged(t *testing.T) {
	post := &fakePost{}
	d, c, log := setup(post)
	status, got := call(d, "POST", letter(ticketFor(d, c), nil), map[string]string{"Sec-Fetch-Site": "same-origin"})
	if status != 200 || got["sent"] != true || len(post.got) != 1 || post.got[0].Message != "Hello there" {
		t.Fatal(status, got, post.got)
	}
	for _, private := range []string{"Ada", "ada@example.com", "Hello", "203.0.113.5"} {
		if strings.Contains(log.String(), private) {
			t.Errorf("%q was logged: %s", private, log)
		}
	}
}

func TestRefusals(t *testing.T) {
	for name, test := range map[string]struct {
		change  func(*message)
		headers map[string]string
		status  int
		reason  string
	}{
		"no name":         {func(m *message) { m.Name = "  " }, nil, 422, "name"},
		"long name":       {func(m *message) { m.Name = strings.Repeat("a", 101) }, nil, 422, "name"},
		"two-line name":   {func(m *message) { m.Name = "Ada\r\nBcc: x@example.com" }, nil, 422, "name"},
		"no email":        {func(m *message) { m.Email = "ada" }, nil, 422, "email"},
		"no domain":       {func(m *message) { m.Email = "ada@localhost" }, nil, 422, "email"},
		"named email":     {func(m *message) { m.Email = "Ada <ada@example.com>" }, nil, 422, "email"},
		"two emails":      {func(m *message) { m.Email = "a@example.com, b@example.com" }, nil, 422, "email"},
		"two-line email":  {func(m *message) { m.Email = "a@example.com\r\nBcc: b@example.com" }, nil, 422, "email"},
		"no message":      {func(m *message) { m.Message = "\n " }, nil, 422, "message"},
		"long message":    {func(m *message) { m.Message = strings.Repeat("é", 5001) }, nil, 422, "message"},
		"made-up ticket":  {func(m *message) { m.Ticket = "1.abc" }, nil, 409, "ticket"},
		"no ticket":       {func(m *message) { m.Ticket = "" }, nil, 409, "ticket"},
		"another website": {nil, map[string]string{"Sec-Fetch-Site": "cross-site"}, 403, "origin"},
		"a plain form":    {nil, map[string]string{"Content-Type": "text/plain"}, 415, "type"},
		"far too much":    {func(m *message) { m.Message = strings.Repeat("a", maxBody) }, nil, 400, "unreadable"},
	} {
		t.Run(name, func(t *testing.T) {
			post := &fakePost{}
			d, c, _ := setup(post)
			status, got := call(d, "POST", letter(ticketFor(d, c), test.change), test.headers)
			if status != test.status || got["error"] != test.reason || len(post.got) != 0 {
				t.Fatal(status, got, post.got)
			}
		})
	}
}

func TestProgramsAreToldItWorked(t *testing.T) {
	post := &fakePost{}
	d, c, _ := setup(post)
	status, got := call(d, "POST", letter(ticketFor(d, c), func(m *message) { m.Website = "https://spam.example" }), nil)
	if status != 200 || got["sent"] != true || len(post.got) != 0 {
		t.Fatal(status, got, post.got)
	}
}

func TestTicketsHaveAnAge(t *testing.T) {
	d, c, _ := setup(&fakePost{})
	ticket := d.ticket(c.at)
	for _, step := range []struct {
		age    time.Duration
		reason string
	}{{0, "early"}, {2 * time.Second, "early"}, {3 * time.Second, ""}, {12 * time.Hour, ""}, {13 * time.Hour, "ticket"}} {
		if got := (&desk{key: d.key, now: func() time.Time { return c.at.Add(step.age) }}).check(ticket); got != step.reason {
			t.Errorf("after %s: %q", step.age, got)
		}
	}
}

func TestTheInboxCantBeFlooded(t *testing.T) {
	post := &fakePost{}
	d, c, _ := setup(post)
	body := letter(ticketFor(d, c), nil)
	send := func(who string) int {
		status, _ := call(d, "POST", body, map[string]string{"X-Visitor": who})
		return status
	}
	for i := range perVisitor {
		if status := send("one"); status != 200 {
			t.Fatal(i, status)
		}
	}
	if status := send("one"); status != 429 {
		t.Fatal("one visitor:", status)
	}
	for i := range perWindow - perVisitor {
		if status := send(fmt.Sprint("visitor", i)); status != 200 {
			t.Fatal(i, status)
		}
	}
	if status := send("someone new"); status != 429 {
		t.Fatal("everyone:", status)
	}
	c.at = c.at.Add(window)
	if status := send("one"); status != 200 {
		t.Fatal("an hour later:", status)
	}
}

func TestClosedAndFailing(t *testing.T) {
	post := &fakePost{}
	d, c, _ := setup(post)
	body := letter(ticketFor(d, c), nil)
	post.err = errors.New("no")
	if status, got := call(d, "POST", body, nil); status != 502 || got["error"] != "failed" {
		t.Fatal(status, got)
	}
	post.closed = true
	if status, got := call(d, "POST", body, nil); status != 503 || got["error"] != "closed" {
		t.Fatal(status, got)
	}
	if _, got := call(d, "GET", "", nil); got["ready"] != false || got["ticket"] != nil {
		t.Fatal(got)
	}
}

// A mail server that takes one message and hands back everything it was told.
// It starts with TLS, or with startTLS waits until it is asked to encrypt.
func mailServer(t *testing.T, refuse string, startTLS bool) (string, *tls.Config, chan string) {
	t.Helper()
	https := httptest.NewUnstartedServer(http.NotFoundHandler())
	https.StartTLS()
	t.Cleanup(https.Close)
	roots := x509.NewCertPool()
	roots.AddCert(https.Certificate())
	keys := &tls.Config{Certificates: https.TLS.Certificates}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	if !startTLS {
		listener = tls.NewListener(listener, keys)
	}
	t.Cleanup(func() { listener.Close() })
	said := make(chan string, 1)
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		in, all, data, private := bufio.NewReader(conn), "", false, !startTLS
		fmt.Fprint(conn, "220 test\r\n")
		defer func() { said <- all }()
		for {
			line, err := in.ReadString('\n')
			if err != nil {
				return
			}
			all += line
			switch word, _, _ := strings.Cut(strings.TrimSpace(line), " "); {
			case data && word == ".":
				data = false
				fmt.Fprint(conn, "250 taken\r\n")
			case data:
			case refuse != "" && word == refuse:
				fmt.Fprint(conn, "535 no\r\n")
			case word == "EHLO" && !private:
				fmt.Fprint(conn, "250-test\r\n250 STARTTLS\r\n")
			case word == "STARTTLS":
				fmt.Fprint(conn, "220 go ahead\r\n")
				conn = tls.Server(conn, keys)
				in, private = bufio.NewReader(conn), true
			case word == "EHLO":
				fmt.Fprint(conn, "250-test\r\n250 AUTH PLAIN\r\n")
			case word == "AUTH":
				fmt.Fprint(conn, "235 welcome\r\n")
			case word == "DATA":
				data = true
				fmt.Fprint(conn, "354 go on\r\n")
			case word == "QUIT":
				fmt.Fprint(conn, "221 bye\r\n")
				return
			default:
				fmt.Fprint(conn, "250 ok\r\n")
			}
		}
	}()
	return listener.Addr().String(), &tls.Config{RootCAs: roots}, said
}

func TestTheEmailItself(t *testing.T) {
	file := filepath.Join(t.TempDir(), "password")
	addr, config, said := mailServer(t, "", false)
	from := mail.Address{Name: "Portfolio", Address: "lab@example.org"}
	post := &postbox{addr: addr, user: "me@example.com", from: from, to: "inbox@example.net", passwordFile: file, tls: config}
	if post.ready() {
		t.Fatal("ready without a password")
	}
	if err := os.WriteFile(file, []byte("abcd efgh ijkl mnop\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if !post.ready() {
		t.Fatal("not ready with a password")
	}
	name := `Zoë "Z" <b@c.d>, ஹரிஷ்` + strings.Repeat("ஹ", 70)
	text := "வணக்கம்!\n.\nBcc: everyone@example.com\n" + strings.Repeat("long ", 400)
	d, c, _ := setup(post)
	status, got := call(d, "POST", letter(ticketFor(d, c), func(m *message) {
		m.Name = name
		m.Message = text
	}), nil)
	if status != 200 {
		t.Fatal(status, got)
	}
	all := <-said
	if want := base64.StdEncoding.EncodeToString([]byte("\x00me@example.com\x00abcdefghijklmnop")); !strings.Contains(all, "AUTH PLAIN "+want) {
		t.Error("signed in with something else")
	}
	if !strings.Contains(all, "MAIL FROM:<lab@example.org>") {
		t.Error("wrong sender")
	}
	if strings.Count(all, "RCPT TO:") != 1 || !strings.Contains(all, "RCPT TO:<inbox@example.net>") {
		t.Error("wrong recipient")
	}
	_, raw, _ := strings.Cut(all, "DATA\r\n")
	for _, line := range strings.Split(raw, "\r\n") {
		if len(line) > 998 {
			t.Error("a line is too long for email")
		}
	}
	mailed, err := mail.ReadMessage(strings.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	if mailed.Header.Get("Bcc") != "" || mailed.Header.Get("Cc") != "" {
		t.Error("a visitor added a header")
	}
	if shown, err := mailed.Header.AddressList("From"); err != nil || len(shown) != 1 || *shown[0] != from {
		t.Error("from:", shown, err)
	}
	reply, err := mailed.Header.AddressList("Reply-To")
	if err != nil || len(reply) != 1 || reply[0].Address != "ada@example.com" || reply[0].Name != name {
		t.Error("reply-to:", reply, err)
	}
	if subject, _ := new(mime.WordDecoder).DecodeHeader(mailed.Header.Get("Subject")); subject != "Message from "+name {
		t.Error("subject:", subject)
	}
	raws, _ := io.ReadAll(mailed.Body)
	raws, _, _ = bytes.Cut(raws, []byte("\r\n.\r\n"))
	body, err := base64.StdEncoding.DecodeString(strings.ReplaceAll(string(raws), "\r\n", ""))
	if err != nil || !strings.HasPrefix(string(body), strings.TrimSpace(text)) || !strings.Contains(string(body), "ada@example.com") {
		t.Error("body:", string(body), err)
	}
}

func TestItEncryptsBeforeSigningIn(t *testing.T) {
	file := filepath.Join(t.TempDir(), "password")
	_ = os.WriteFile(file, []byte("abcd-efgh-ijkl-mnop"), 0o600)
	hello := message{Name: "Ada", Email: "ada@example.com", Message: "Hi"}
	send := func(refuse string) (string, error) {
		addr, config, said := mailServer(t, refuse, true)
		post := &postbox{addr: addr, startTLS: true, user: "me@example.com", from: mail.Address{Address: "lab@example.org"}, to: "inbox@example.net", passwordFile: file, tls: config}
		err := post.send(hello, time.Now())
		return <-said, err
	}
	all, err := send("")
	if err != nil {
		t.Fatal(err)
	}
	before, after, _ := strings.Cut(all, "STARTTLS\r\n")
	want := base64.StdEncoding.EncodeToString([]byte("\x00me@example.com\x00abcd-efgh-ijkl-mnop"))
	if strings.Contains(before, "AUTH") || !strings.Contains(after, "AUTH PLAIN "+want) || !strings.Contains(after, "DATA\r\n") {
		t.Error("signed in or wrote too early:", all)
	}
	// A server that won't encrypt gets neither the password nor the message.
	all, err = send("STARTTLS")
	if err == nil || !strings.HasPrefix(err.Error(), "encrypt:") || strings.Contains(all, "AUTH") || strings.Contains(all, "MAIL") {
		t.Error(err, all)
	}
}

func TestTheSender(t *testing.T) {
	for raw, want := range map[string]mail.Address{
		"Portfolio <lab@example.org>": {Name: "Portfolio", Address: "lab@example.org"},
		"Lab <lab@example.org>":       {Name: "Lab", Address: "lab@example.org"},
		"lab@example.org":             {Name: "Portfolio", Address: "lab@example.org"},
		"":                            {},
	} {
		if got, err := parseSender(raw); err != nil || got != want {
			t.Errorf("%q: %v %v", raw, got, err)
		}
	}
	if _, err := parseSender("Portfolio lab"); err == nil {
		t.Error("took something that is not an address")
	}
}

func TestAWrongPasswordOrServerIsAnError(t *testing.T) {
	file := filepath.Join(t.TempDir(), "password")
	_ = os.WriteFile(file, []byte("secretword"), 0o600)
	from := mail.Address{Address: "me@example.com"}
	addr, config, _ := mailServer(t, "AUTH", false)
	post := &postbox{addr: addr, user: "me@example.com", from: from, to: "inbox@example.net", passwordFile: file, tls: config}
	err := post.send(message{Name: "Ada", Email: "ada@example.com", Message: "Hi"}, time.Now())
	if err == nil || !strings.HasPrefix(err.Error(), "sign in:") || strings.Contains(err.Error(), "secretword") {
		t.Error(err)
	}
	// Without trusting its certificate, nothing is sent at all.
	addr, _, said := mailServer(t, "", false)
	post = &postbox{addr: addr, user: "me@example.com", from: from, to: "inbox@example.net", passwordFile: file}
	if err := post.send(message{}, time.Now()); err == nil || !strings.HasPrefix(err.Error(), "connect:") {
		t.Error(err)
	}
	if all := <-said; all != "" {
		t.Error("spoke to a stranger:", all)
	}
	free, _ := net.Listen("tcp", "127.0.0.1:0")
	post.addr = free.Addr().String()
	free.Close()
	if err := post.send(message{}, time.Now()); err == nil {
		t.Error("sent to nobody")
	}
}

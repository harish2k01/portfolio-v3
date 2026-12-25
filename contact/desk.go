package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"log/slog"
	"mime"
	"net/http"
	"net/mail"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	maxBody    = 32 << 10
	maxName    = 100
	maxEmail   = 254
	maxMessage = 5000

	// Nobody fills in the form faster than this, but programs do.
	minAge = 3 * time.Second
	maxAge = 12 * time.Hour

	window     = time.Hour
	perVisitor = 5
	perWindow  = 20
)

type message struct {
	Name    string `json:"name"`
	Email   string `json:"email"`
	Message string `json:"message"`
	// Hidden from people. Programs that fill in every field give themselves away.
	Website string `json:"website"`
	Ticket  string `json:"ticket"`
}

type sender interface {
	ready() bool
	send(message, time.Time) error
}

// desk takes messages in, and decides which ones are passed on.
type desk struct {
	post sender
	key  []byte
	now  func() time.Time
	log  *slog.Logger

	mu   sync.Mutex
	seen []visit
}

type visit struct {
	who string
	at  time.Time
}

func newDesk(post sender, key []byte, now func() time.Time, log *slog.Logger) *desk {
	return &desk{post: post, key: key, now: now, log: log}
}

func (d *desk) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("GET /contact", d.open)
	mux.HandleFunc("POST /contact", d.take)
	return mux
}

func answer(w http.ResponseWriter, status int, body map[string]any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// open says whether the form can be used, and gives the page a ticket for it.
func (d *desk) open(w http.ResponseWriter, _ *http.Request) {
	if !d.post.ready() {
		answer(w, http.StatusOK, map[string]any{"ready": false})
		return
	}
	answer(w, http.StatusOK, map[string]any{"ready": true, "ticket": d.ticket(d.now())})
}

func (d *desk) take(w http.ResponseWriter, r *http.Request) {
	refuse := func(status int, reason string) {
		d.log.Info("refused", "reason", reason)
		answer(w, status, map[string]any{"error": reason})
	}
	// Another website can't send this type without asking first, and it is never
	// told yes. Browsers also say where a request came from.
	kind, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if kind != "application/json" {
		refuse(http.StatusUnsupportedMediaType, "type")
		return
	}
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" {
		refuse(http.StatusForbidden, "origin")
		return
	}
	var m message
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody)).Decode(&m); err != nil {
		refuse(http.StatusBadRequest, "unreadable")
		return
	}
	if m.Website != "" {
		// Let it believe that it worked.
		d.log.Info("dropped", "reason", "trap")
		answer(w, http.StatusOK, map[string]any{"sent": true})
		return
	}
	if reason := d.check(m.Ticket); reason != "" {
		refuse(http.StatusConflict, reason)
		return
	}
	m.Name = strings.TrimSpace(m.Name)
	m.Email = strings.TrimSpace(m.Email)
	m.Message = strings.TrimSpace(strings.ReplaceAll(m.Message, "\r\n", "\n"))
	if field := invalid(m); field != "" {
		refuse(http.StatusUnprocessableEntity, field)
		return
	}
	if !d.post.ready() {
		refuse(http.StatusServiceUnavailable, "closed")
		return
	}
	now := d.now()
	if !d.allow(r.Header.Get("X-Visitor"), now) {
		w.Header().Set("Retry-After", strconv.Itoa(int(window.Seconds())))
		refuse(http.StatusTooManyRequests, "busy")
		return
	}
	if err := d.post.send(m, now); err != nil {
		d.log.Error("not sent", "error", err)
		answer(w, http.StatusBadGateway, map[string]any{"error": "failed"})
		return
	}
	d.log.Info("sent")
	answer(w, http.StatusOK, map[string]any{"sent": true})
}

// invalid names the first field that can't be used, if there is one.
func invalid(m message) string {
	if n := utf8.RuneCountInString(m.Name); n == 0 || n > maxName || !oneLine(m.Name) {
		return "name"
	}
	if !validEmail(m.Email) {
		return "email"
	}
	if n := utf8.RuneCountInString(m.Message); n < 2 || n > maxMessage {
		return "message"
	}
	return ""
}

func oneLine(s string) bool {
	return utf8.ValidString(s) && !strings.ContainsFunc(s, func(r rune) bool {
		return unicode.IsControl(r) || r == '\u2028' || r == '\u2029'
	})
}

func validEmail(s string) bool {
	if len(s) > maxEmail || !oneLine(s) {
		return false
	}
	parsed, err := mail.ParseAddress(s)
	// ParseAddress also takes "Name <a@b.c>"; only the bare address is wanted.
	if err != nil || parsed.Address != s {
		return false
	}
	_, domain, _ := strings.Cut(s, "@")
	return strings.Contains(strings.Trim(domain, "."), ".")
}

// A ticket is the time the form was opened, signed so it can't be made up.
func (d *desk) ticket(at time.Time) string {
	stamp := strconv.FormatInt(at.UnixMilli(), 10)
	return stamp + "." + d.sign(stamp)
}

func (d *desk) sign(stamp string) string {
	mac := hmac.New(sha256.New, d.key)
	mac.Write([]byte(stamp))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (d *desk) check(ticket string) string {
	stamp, signature, _ := strings.Cut(ticket, ".")
	if !hmac.Equal([]byte(signature), []byte(d.sign(stamp))) {
		return "ticket"
	}
	millis, err := strconv.ParseInt(stamp, 10, 64)
	if err != nil {
		return "ticket"
	}
	switch age := d.now().Sub(time.UnixMilli(millis)); {
	case age < minAge:
		return "early"
	case age > maxAge:
		return "ticket"
	}
	return ""
}

// allow counts what was passed on in the last hour, from one visitor and from
// everyone, so the form can't be used to flood the inbox. It lives in memory
// only, and addresses are forgotten after the hour.
func (d *desk) allow(who string, now time.Time) bool {
	d.mu.Lock()
	defer d.mu.Unlock()
	recent, mine := d.seen[:0], 0
	for _, v := range d.seen {
		if now.Sub(v.at) < window {
			recent = append(recent, v)
			if v.who == who {
				mine++
			}
		}
	}
	d.seen = recent
	if len(recent) >= perWindow || mine >= perVisitor {
		return false
	}
	d.seen = append(d.seen, visit{who, now})
	return true
}

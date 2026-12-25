package main

import (
	"bytes"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"mime"
	"net"
	"net/mail"
	"net/smtp"
	"os"
	"strings"
	"time"
)

// postbox hands messages to a mail server over TLS.
type postbox struct {
	addr         string
	from         string
	to           string
	passwordFile string
	tls          *tls.Config
}

// The password is read each time, so a new one works without a restart.
func (p *postbox) password() string {
	raw, err := os.ReadFile(p.passwordFile)
	if err != nil {
		return ""
	}
	// Google shows app passwords in groups of four, with spaces in between.
	return strings.Join(strings.Fields(string(raw)), "")
}

func (p *postbox) ready() bool {
	return p.from != "" && p.to != "" && p.password() != ""
}

func (p *postbox) send(m message, at time.Time) error {
	host, _, err := net.SplitHostPort(p.addr)
	if err != nil {
		return fmt.Errorf("mail server address: %w", err)
	}
	config := &tls.Config{}
	if p.tls != nil {
		config = p.tls.Clone()
	}
	config.ServerName = host
	config.MinVersion = tls.VersionTLS12
	conn, err := tls.DialWithDialer(&net.Dialer{Timeout: 10 * time.Second}, "tcp", p.addr, config)
	if err != nil {
		return fmt.Errorf("connect: %w", err)
	}
	defer conn.Close()
	if err := conn.SetDeadline(time.Now().Add(20 * time.Second)); err != nil {
		return err
	}
	client, err := smtp.NewClient(conn, host)
	if err != nil {
		return fmt.Errorf("greet: %w", err)
	}
	if err := client.Auth(smtp.PlainAuth("", p.from, p.password(), host)); err != nil {
		return fmt.Errorf("sign in: %w", err)
	}
	if err := client.Mail(p.from); err != nil {
		return fmt.Errorf("sender: %w", err)
	}
	if err := client.Rcpt(p.to); err != nil {
		return fmt.Errorf("recipient: %w", err)
	}
	body, err := client.Data()
	if err != nil {
		return fmt.Errorf("data: %w", err)
	}
	if _, err := body.Write(p.compose(m, at)); err != nil {
		return fmt.Errorf("write: %w", err)
	}
	// The server accepts or refuses the message here.
	if err := body.Close(); err != nil {
		return fmt.Errorf("accept: %w", err)
	}
	// It has the message now, so a clumsy goodbye is not a failure.
	_ = client.Quit()
	return nil
}

// compose writes a plain text email. A visitor's words only end up in encoded
// places, so they can't add headers or recipients.
func (p *postbox) compose(m message, at time.Time) []byte {
	id := make([]byte, 16)
	_, _ = rand.Read(id)
	_, domain, _ := strings.Cut(p.from, "@")
	var out bytes.Buffer
	header := func(name, value string) {
		// A long name in another script comes as several encoded words. One to a
		// line keeps every line within what email allows.
		fmt.Fprintf(&out, "%s: %s\r\n", name, strings.ReplaceAll(value, "?= =?", "?=\r\n =?"))
	}
	header("From", (&mail.Address{Name: "Portfolio", Address: p.from}).String())
	header("To", (&mail.Address{Address: p.to}).String())
	header("Reply-To", (&mail.Address{Name: m.Name, Address: m.Email}).String())
	header("Subject", mime.QEncoding.Encode("utf-8", "Message from "+m.Name))
	header("Date", at.Format(time.RFC1123Z))
	header("Message-ID", "<"+hex.EncodeToString(id)+"@"+domain+">")
	header("MIME-Version", "1.0")
	header("Content-Type", "text/plain; charset=utf-8")
	header("Content-Transfer-Encoding", "base64")
	out.WriteString("\r\n")
	text := fmt.Sprintf("%s\n\n--\n%s\n%s\nSent with the contact form on your website. Reply to answer them.\n", m.Message, m.Name, m.Email)
	encoded := base64.StdEncoding.EncodeToString([]byte(text))
	for len(encoded) > 76 {
		out.WriteString(encoded[:76] + "\r\n")
		encoded = encoded[76:]
	}
	out.WriteString(encoded + "\r\n")
	return out.Bytes()
}

// Command contact turns the website's contact form into an email.
//
// Only the site's own NGINX talks to it, inside the cluster. It can write to
// one address, which is set when it starts and never comes from a visitor, so
// it is no use for sending mail to anyone else. Messages are not stored and
// never logged.
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

func env(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		log.Error("no randomness", "error", err)
		os.Exit(1)
	}
	from, err := parseSender(os.Getenv("CONTACT_FROM"))
	if err != nil {
		log.Error("CONTACT_FROM is not an address", "error", err)
		os.Exit(1)
	}
	addr := env("SMTP_ADDR", "smtp.mail.me.com:587")
	post := &postbox{
		addr:         addr,
		startTLS:     !strings.HasSuffix(addr, ":465"),
		user:         env("SMTP_USER", from.Address),
		from:         from,
		to:           os.Getenv("CONTACT_TO"),
		passwordFile: env("CONTACT_PASSWORD_FILE", "/run/contact/password"),
	}
	server := &http.Server{
		Addr:              env("LISTEN", ":8082"),
		Handler:           newDesk(post, key, time.Now, log).routes(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      40 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    8 << 10,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		// Long enough to finish a message that is on its way.
		end, cancel := context.WithTimeout(context.Background(), 25*time.Second)
		defer cancel()
		_ = server.Shutdown(end)
	}()
	log.Info("listening", "addr", server.Addr, "ready", post.ready())
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Error("stopped", "error", err)
		os.Exit(1)
	}
}

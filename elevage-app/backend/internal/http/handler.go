package http

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/yedikhg/elevage-app/internal/service"
)

type Handler struct {
	svc    *service.Service
	logger *slog.Logger
	demo   bool
	token  string
}

func New(svc *service.Service, logger *slog.Logger) *Handler {
	return &Handler{svc: svc, logger: logger, demo: os.Getenv("ELEVAGE_DEMO") == "true", token: os.Getenv("ELEVAGE_ACCESS_TOKEN")}
}

func (h *Handler) Routes() http.Handler {
	mux := http.NewServeMux()

	// Arrivages
	mux.HandleFunc("GET /api/arrivages", h.listerArrivages)
	mux.HandleFunc("POST /api/arrivages", h.creerArrivage)
	mux.HandleFunc("GET /api/arrivages/{id}/etat", h.etatArrivage)

	// Conduite et suivi financier des lots
	mux.HandleFunc("GET /api/arrivages/{id}/depenses", h.listerDepenses)
	mux.HandleFunc("POST /api/arrivages/{id}/depenses", h.ajouterDepense)
	mux.HandleFunc("GET /api/arrivages/{id}/journal", h.listerJournal)
	mux.HandleFunc("POST /api/arrivages/{id}/journal", h.ajouterJournal)
	mux.HandleFunc("POST /api/arrivages/{id}/sorties", h.ajouterSortie)
	mux.HandleFunc("GET /api/rapports/lots", h.rapportsLots)

	// Mortalités
	mux.HandleFunc("POST /api/arrivages/{id}/mortalites", h.enregistrerMortalite)

	// Ventes
	mux.HandleFunc("GET /api/ventes", h.listerVentes)
	mux.HandleFunc("GET /api/ventes/{id}", h.obtenirVente)
	mux.HandleFunc("POST /api/arrivages/{id}/ventes", h.enregistrerVente)

	// Paiements
	mux.HandleFunc("POST /api/ventes/{id}/paiements", h.enregistrerPaiement)

	// Corrections
	mux.HandleFunc("POST /api/corrections", h.annulerMouvement)

	// Référentiels
	mux.HandleFunc("GET /api/proprietaires", h.listerProprietaires)
	mux.HandleFunc("POST /api/proprietaires", h.creerProprietaire)
	mux.HandleFunc("GET /api/clients", h.listerClients)
	mux.HandleFunc("POST /api/clients", h.creerClient)
	mux.HandleFunc("GET /api/utilisateurs", h.listerUtilisateurs)
	mux.HandleFunc("POST /api/utilisateurs/moi/pin", h.changerPIN)

	// Santé
	mux.HandleFunc("GET /api/sante", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if h.svc.Ping(ctx) != nil {
			repondreJSON(w, 503, map[string]string{"statut": "indisponible"})
			return
		}
		repondreJSON(w, 200, map[string]string{"statut": "ok"})
	})

	return corsMiddleware(h.auth(h.withMutation(mux)))
}

// --- Helpers ---

func repondreJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func erreurJSON(w http.ResponseWriter, code int, msg string) {
	repondreJSON(w, code, map[string]string{"erreur": msg})
}

func lireJSON(r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, 1<<20)
	return json.NewDecoder(r.Body).Decode(v)
}

func idDepuisURL(r *http.Request, segment string) (int64, bool) {
	s := r.PathValue(segment)
	id, err := strconv.ParseInt(s, 10, 64)
	return id, err == nil && id > 0
}

// idUtilisateur lit l'id de l'utilisateur depuis le header X-User-ID.
// Pour une vraie auth, remplacer par JWT.
func idUtilisateur(r *http.Request) (int64, bool) {
	s := r.Header.Get("X-User-ID")
	if s == "" {
		s = "1" // valeur par défaut pour faciliter les tests
	}
	id, err := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
	return id, err == nil && id > 0
}

// codeErreurService traduit une erreur service en code HTTP.
func codeErreurService(err error) int {
	switch {
	case errors.Is(err, service.ErrArrivageInconnu),
		errors.Is(err, service.ErrVenteIntrouvable),
		errors.Is(err, service.ErrMouvementIntrouvable),
		errors.Is(err, service.ErrUtilisateurInconnu):
		return http.StatusNotFound
	case errors.Is(err, service.ErrSaisieExploitation),
		errors.Is(err, service.ErrReferenceInvalide),
		errors.Is(err, service.ErrDateInvalide),
		errors.Is(err, service.ErrPrixInvalide),
		errors.Is(err, service.ErrModePaiementInvalide),
		errors.Is(err, service.ErrCorrectionVente),
		errors.Is(err, service.ErrNombreInvalide),
		errors.Is(err, service.ErrPlusDeMortsQueDeVivantes),
		errors.Is(err, service.ErrSommeParts),
		errors.Is(err, service.ErrPaiementExcessif),
		errors.Is(err, service.ErrPINInvalide):
		return http.StatusUnprocessableEntity
	default:
		return http.StatusInternalServerError
	}
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		allowed := []string{"http://localhost:5173", "http://127.0.0.1:5173", "https://elevage-demo-frontend.onrender.com", "https://elevage-demo-web.onrender.com"}
		allowed = append(allowed, strings.Split(os.Getenv("ELEVAGE_ALLOWED_ORIGINS"), ",")...)
		if origin != "" {
			found := false
			for _, candidate := range allowed {
				if origin == strings.TrimSpace(candidate) {
					found = true
					break
				}
			}
			if !found {
				erreurJSON(w, 403, "origine non autorisée")
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Add("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-User-ID, Idempotency-Key, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// Only an explicitly selected synthetic demo is public. Private mode uses a
// single administrator access token supplied by the server configuration.
func (h *Handler) auth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/sante" && r.Method == "GET" {
			next.ServeHTTP(w, r)
			return
		}
		if !userHeaderValid(r) {
			erreurJSON(w, 401, "utilisateur invalide")
			return
		}
		if h.demo {
			if r.URL.Path == "/api/utilisateurs" || r.URL.Path == "/api/utilisateurs/moi/pin" {
				erreurJSON(w, 403, "gestion des utilisateurs indisponible dans la démonstration")
				return
			}
		} else {
			provided := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
			if len(h.token) < 32 || subtle.ConstantTimeCompare([]byte(provided), []byte(h.token)) != 1 || !strings.HasPrefix(r.Header.Get("Authorization"), "Bearer ") {
				erreurJSON(w, 401, "authentification requise")
				return
			}
		}
		r.Header.Set("X-User-ID", "1")
		next.ServeHTTP(w, r)
	})
}

func (h *Handler) erreurService(w http.ResponseWriter, err error) {
	code := codeErreurService(err)
	if code >= 500 {
		h.logger.Error("erreur service", "err", err)
		erreurJSON(w, code, "erreur interne")
		return
	}
	erreurJSON(w, code, err.Error())
}

package http

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type authResult struct {
	Token   string `json:"token"`
	Account struct {
		ID int64 `json:"id"`
	} `json:"account"`
	Workspace struct {
		ID           int64  `json:"id"`
		Role         string `json:"role"`
		Proprietaire int64  `json:"proprietaire_id"`
	} `json:"workspace"`
}

func requestAs(h *Handler, method, path, body, token, key string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	if key != "" {
		r.Header.Set("Idempotency-Key", key)
	}
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	h.Routes().ServeHTTP(w, r)
	return w
}
func registerAccount(t *testing.T, h *Handler, email, invite string) authResult {
	t.Helper()
	body, _ := json.Marshal(map[string]string{"nom": "Test " + email, "email": email, "password": "test-password-very-strong", "exploitation": "Ferme " + email, "invitation": invite})
	w := requestAs(h, "POST", "/api/auth/register", string(body), "", "")
	if w.Code != 201 {
		t.Fatalf("register %d %s", w.Code, w.Body)
	}
	var r authResult
	if err := json.Unmarshal(w.Body.Bytes(), &r); err != nil || r.Token == "" {
		t.Fatalf("invalid session %s %v", w.Body, err)
	}
	return r
}
func TestTenantsIsolationInvitationsAndParts(t *testing.T) {
	h, _, _ := fixtureRaw(t)
	if w := requestAs(h, "GET", "/api/arrivages", "", "", ""); w.Code != 401 {
		t.Fatalf("legacy public access %d", w.Code)
	}
	a := registerAccount(t, h, "a@example.invalid", "")
	b := registerAccount(t, h, "b@example.invalid", "")
	if a.Workspace.ID == b.Workspace.ID || a.Workspace.Role != "owner" || b.Workspace.Role != "owner" {
		t.Fatal("not independent")
	}
	for _, s := range []authResult{a, b} {
		w := requestAs(h, "GET", "/api/arrivages", "", s.Token, "")
		if w.Code != 200 || w.Body.String() != "[]\n" {
			t.Fatalf("nonempty new account: %d %s", w.Code, w.Body)
		}
	}
	w := requestAs(h, "POST", "/api/proprietaires", `{"nom":"Associé fictif A"}`, a.Token, "same-key")
	if w.Code != 201 {
		t.Fatal(w.Body)
	}
	var p struct{ ID int64 }
	json.Unmarshal(w.Body.Bytes(), &p)
	body := fmt.Sprintf(`{"effectif_initial":1000,"prix_unitaire_cts":100,"recu_le":"%s","notes":"Lot secret A","parts":[{"proprietaire_id":%d,"effectif":500},{"proprietaire_id":%d,"effectif":500}]}`, time.Now().UTC().Format("2006-01-02"), a.Workspace.Proprietaire, p.ID)
	w = requestAs(h, "POST", "/api/arrivages", body, a.Token, "create-lot")
	if w.Code != 201 {
		t.Fatalf("lot %d %s", w.Code, w.Body)
	}
	var lot struct{ ID int64 }
	json.Unmarshal(w.Body.Bytes(), &lot)
	// Every route that takes a child or parent ID must never reach tenant A.
	for _, path := range []string{fmt.Sprintf("/api/arrivages/%d/etat", lot.ID), fmt.Sprintf("/api/arrivages/%d/journal", lot.ID), fmt.Sprintf("/api/arrivages/%d/depenses", lot.ID), "/api/rapports/lots", "/api/proprietaires"} {
		w = requestAs(h, "GET", path, "", b.Token, "")
		if strings.Contains(w.Body.String(), "secret A") || strings.Contains(w.Body.String(), "Associé fictif A") {
			t.Fatal("tenant leaked " + path)
		}
	}
	w = requestAs(h, "POST", fmt.Sprintf("/api/arrivages/%d/ventes", lot.ID), `{"nombre":1,"prix_unitaire_cts":100}`, b.Token, "same-key")
	if w.Code != 404 {
		t.Fatalf("IDOR sale %d %s", w.Code, w.Body)
	}
	w = requestAs(h, "POST", "/api/auth/invitations", `{"email":"viewer@example.invalid"}`, a.Token, "")
	if w.Code != 201 {
		t.Fatalf("invite %d %s", w.Code, w.Body)
	}
	var inv struct{ Code string }
	json.Unmarshal(w.Body.Bytes(), &inv)
	if inv.Code == "" {
		t.Fatal("missing code")
	}
	v := registerAccount(t, h, "viewer@example.invalid", inv.Code)
	if v.Workspace.ID != a.Workspace.ID || v.Workspace.Role != "viewer" {
		t.Fatalf("incorrect invite role %+v", v)
	}
	w = requestAs(h, "GET", "/api/arrivages", "", v.Token, "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), "Lot secret A") {
		t.Fatalf("viewer cannot read %d %s", w.Code, w.Body)
	}
	if w = requestAs(h, "POST", "/api/clients", `{"nom":"bad"}`, v.Token, "viewer-write"); w.Code != 403 {
		t.Fatalf("viewer wrote %d", w.Code)
	}
	if w = requestAs(h, "POST", "/api/auth/invitations", `{"email":"another@example.invalid"}`, v.Token, ""); w.Code != 403 {
		t.Fatalf("viewer invited %d", w.Code)
	}
	if w = requestAs(h, "POST", fmt.Sprintf("/api/auth/members/%d/revoke", v.Account.ID), "{}", a.Token, ""); w.Code != 200 {
		t.Fatalf("revoke %d %s", w.Code, w.Body)
	}
	if w = requestAs(h, "GET", "/api/arrivages", "", v.Token, ""); w.Code != 401 {
		t.Fatalf("revoked reader retained access %d", w.Code)
	}
}
func TestTenantChildrenAndSessions(t *testing.T) {
	h, db, _ := fixtureRaw(t)
	a := registerAccount(t, h, "alpha@example.invalid", "")
	b := registerAccount(t, h, "beta@example.invalid", "")
	create := func(path, body, key string) int64 {
		w := requestAs(h, "POST", path, body, a.Token, key)
		if w.Code != 201 {
			t.Fatalf("%s %d %s", path, w.Code, w.Body)
		}
		var m map[string]int64
		_ = json.Unmarshal(w.Body.Bytes(), &m)
		if m["vente_id"] > 0 {
			return m["vente_id"]
		}
		return m["id"]
	}
	cid := create("/api/clients", `{"nom":"CLIENT ALPHA CONFIDENTIEL","telephone":"0000000000"}`, "tenant-client")
	lid := create("/api/arrivages", fmt.Sprintf(`{"effectif_initial":10,"prix_unitaire_cts":100,"parts":[{"proprietaire_id":%d,"effectif":10}]}`, a.Workspace.Proprietaire), "tenant-lot")
	saleid := create(fmt.Sprintf("/api/arrivages/%d/ventes", lid), fmt.Sprintf(`{"nombre":1,"prix_unitaire_cts":100,"client_id":%d,"est_credit":true}`, cid), "tenant-sale")
	create(fmt.Sprintf("/api/arrivages/%d/depenses", lid), `{"categorie":"autre","montant_cts":100,"libelle":"DEPENSE ALPHA CONFIDENTIEL"}`, "tenant-expense")
	create(fmt.Sprintf("/api/arrivages/%d/journal", lid), `{"observations":"JOURNAL ALPHA CONFIDENTIEL"}`, "tenant-journal")
	for _, path := range []string{fmt.Sprintf("/api/ventes/%d", saleid), fmt.Sprintf("/api/arrivages/%d/etat", lid), fmt.Sprintf("/api/arrivages/%d/journal", lid), fmt.Sprintf("/api/arrivages/%d/depenses", lid)} {
		w := requestAs(h, "GET", path, "", b.Token, "")
		if w.Code != 404 {
			t.Fatalf("IDOR GET %s %d %s", path, w.Code, w.Body)
		}
	}
	for _, path := range []string{"/api/clients", "/api/ventes", "/api/rapports/lots"} {
		w := requestAs(h, "GET", path, "", b.Token, "")
		if w.Code != 200 || w.Body.String() != "[]\n" {
			t.Fatalf("IDOR list %s %d %s", path, w.Code, w.Body)
		}
	}
	for _, v := range []struct{ path, body string }{
		{fmt.Sprintf("/api/ventes/%d/paiements", saleid), `{"montant_cts":10}`},
		{fmt.Sprintf("/api/arrivages/%d/depenses", lid), `{"categorie":"autre","montant_cts":100,"libelle":"bad"}`},
		{fmt.Sprintf("/api/arrivages/%d/journal", lid), `{"observations":"bad"}`},
		{fmt.Sprintf("/api/arrivages/%d/mortalites", lid), `{"nombre":1}`},
	} {
		w := requestAs(h, "POST", v.path, v.body, b.Token, "id-"+v.path[strings.LastIndex(v.path, "/")+1:])
		if w.Code != 404 {
			t.Fatalf("IDOR child %s %d %s", v.path, w.Code, w.Body)
		}
	}
	if w := requestAs(h, "POST", "/api/auth/switch", fmt.Sprintf(`{"workspace_id":%d}`, a.Workspace.ID), b.Token, ""); w.Code != 403 {
		t.Fatalf("unauthorized switch %d", w.Code)
	}
	if w := requestAs(h, "POST", "/api/auth/login", `{"email":"alpha@example.invalid","password":"wrong-password!"}`, "", ""); w.Code != 401 {
		t.Fatalf("incorrect password %d", w.Code)
	}
	w := requestAs(h, "POST", "/api/auth/login", `{"email":"alpha@example.invalid","password":"test-password-very-strong"}`, "", "")
	if w.Code != 200 {
		t.Fatalf("login %d %s", w.Code, w.Body)
	}
	var login authResult
	_ = json.Unmarshal(w.Body.Bytes(), &login)
	if login.Token == a.Token || login.Workspace.ID != a.Workspace.ID {
		t.Fatal("new session incorrect")
	}
	var hashed string
	if err := db.DB().QueryRow("SELECT password_hash FROM comptes WHERE id=$1", a.Account.ID).Scan(&hashed); err != nil || !strings.HasPrefix(hashed, "$2a$12$") {
		t.Fatalf("missing bcrypt 12 %v", err)
	}
	if w := requestAs(h, "POST", "/api/auth/logout", "{}", login.Token, ""); w.Code != 200 {
		t.Fatal(w.Body)
	}
	if w := requestAs(h, "GET", "/api/clients", "", login.Token, ""); w.Code != 401 {
		t.Fatalf("logout token accepted %d", w.Code)
	}
	if _, err := db.DB().Exec("UPDATE sessions_exploitation SET expires_at=now()-interval '1 second' WHERE compte_id=$1", a.Account.ID); err != nil {
		t.Fatal(err)
	}
	if w := requestAs(h, "GET", "/api/clients", "", a.Token, ""); w.Code != 401 {
		t.Fatalf("expired token accepted %d", w.Code)
	}
}
func TestInvitationScopeExpirationAndSwitch(t *testing.T) {
	h, db, _ := fixtureRaw(t)
	a := registerAccount(t, h, "owner@example.invalid", "")
	b := registerAccount(t, h, "existing@example.invalid", "")
	makeInvite := func(email string) string {
		w := requestAs(h, "POST", "/api/auth/invitations", fmt.Sprintf(`{"email":%q}`, email), a.Token, "")
		if w.Code != 201 {
			t.Fatal(w.Body)
		}
		var i struct{ Code string }
		_ = json.Unmarshal(w.Body.Bytes(), &i)
		return i.Code
	}
	code := makeInvite("existing@example.invalid")
	wrong := requestAs(h, "POST", "/api/auth/register", fmt.Sprintf(`{"nom":"Wrong","email":"other@example.invalid","password":"very-long-password","invitation":%q}`, code), "", "")
	if wrong.Code != 403 {
		t.Fatalf("wrong email %d %s", wrong.Code, wrong.Body)
	}
	w := requestAs(h, "POST", "/api/auth/invitations/accept", fmt.Sprintf(`{"code":%q}`, code), b.Token, "")
	if w.Code != 200 {
		t.Fatalf("accept %d %s", w.Code, w.Body)
	}
	var view authResult
	_ = json.Unmarshal(w.Body.Bytes(), &view)
	if view.Workspace.ID != a.Workspace.ID || view.Workspace.Role != "viewer" {
		t.Fatal(w.Body)
	}
	if w := requestAs(h, "GET", "/api/auth/me", "", b.Token, ""); w.Code != 401 {
		t.Fatalf("old session kept after switch %d", w.Code)
	}
	if w := requestAs(h, "POST", "/api/auth/invitations/accept", fmt.Sprintf(`{"code":%q}`, code), view.Token, ""); w.Code != 422 {
		t.Fatalf("replayed invite %d", w.Code)
	}
	w = requestAs(h, "POST", "/api/auth/switch", fmt.Sprintf(`{"workspace_id":%d}`, b.Workspace.ID), view.Token, "")
	if w.Code != 200 {
		t.Fatal(w.Body)
	}
	var own authResult
	_ = json.Unmarshal(w.Body.Bytes(), &own)
	if own.Workspace.Role != "owner" || own.Workspace.ID != b.Workspace.ID {
		t.Fatal(w.Body)
	}
	code = makeInvite("expired@example.invalid")
	if _, err := db.DB().Exec("UPDATE invitations_exploitation SET expires_at=now()-interval '1 second' WHERE email='expired@example.invalid'"); err != nil {
		t.Fatal(err)
	}
	w = requestAs(h, "POST", "/api/auth/register", fmt.Sprintf(`{"nom":"Expired","email":"expired@example.invalid","password":"very-long-password","invitation":%q}`, code), "", "")
	if w.Code != 422 {
		t.Fatalf("expired invite %d", w.Code)
	}
}

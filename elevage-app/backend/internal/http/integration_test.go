package http

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"github.com/lib/pq"
	"io"
	"log/slog"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/yedikhg/elevage-app/internal/service"
	"github.com/yedikhg/elevage-app/internal/store"
)

func TestPrivateByDefault(t *testing.T) {
	t.Setenv("ELEVAGE_DEMO", "")
	t.Setenv("ELEVAGE_ACCESS_TOKEN", "")
	h := New(nil, slog.New(slog.NewTextHandler(io.Discard, nil))).Routes()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("POST", "/api/arrivages", strings.NewReader("{}")))
	if w.Code != 401 {
		t.Fatalf("unauthenticated data access: %d", w.Code)
	}
}
func fixture(t *testing.T) (*Handler, *store.DB) { return fixtureDatabase(t, true) }
func fixtureRaw(t *testing.T) (*Handler, *store.DB, string) {
	t.Helper()
	dsn := os.Getenv("ELEVAGE_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("ELEVAGE_TEST_DATABASE_URL not set")
	}
	u, err := url.Parse(dsn)
	if err != nil || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost") {
		t.Fatal("integration tests require local database")
	}
	root, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	schema := fmt.Sprintf("audit_%d", time.Now().UnixNano())
	if _, err = root.Exec("CREATE SCHEMA " + schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		rows, err := root.Query("SELECT schema_name FROM " + pq.QuoteIdentifier(schema) + ".exploitations")
		if err == nil {
			var names []string
			for rows.Next() {
				var name string
				if rows.Scan(&name) == nil {
					names = append(names, name)
				}
			}
			rows.Close()
			for _, name := range names {
				root.Exec("DROP SCHEMA " + pq.QuoteIdentifier(name) + " CASCADE")
			}
		}
		root.Exec("DROP SCHEMA " + schema + " CASCADE")
		root.Close()
	})
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := store.New(u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	files, _ := filepath.Glob("../../migrations/*.sql")
	if len(files) == 0 {
		t.Fatal("missing migrations")
	}
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.DB().Exec(string(b)); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
	}
	return New(service.New(db), slog.New(slog.NewTextHandler(io.Discard, nil))), db, u.String()
}

var fixtureTokens sync.Map

func fixtureDatabase(t *testing.T, withLot bool) (*Handler, *store.DB) {
	h, global, dsn := fixtureRaw(t)
	a := registerAccount(t, h, "fixture@example.invalid", "")
	fixtureTokens.Store(h, a.Token)
	t.Cleanup(func() { fixtureTokens.Delete(h) })
	var schema string
	if err := global.DB().QueryRow("SELECT schema_name FROM exploitations WHERE id=$1", a.Workspace.ID).Scan(&schema); err != nil {
		t.Fatal(err)
	}
	u, _ := url.Parse(dsn)
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := store.New(u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	if _, err = db.DB().Exec("INSERT INTO proprietaires(nom) VALUES('Deuxième propriétaire fictif')"); err != nil {
		t.Fatal(err)
	}
	if withLot {
		if _, err = db.DB().Exec("INSERT INTO arrivages(id,recu_le,effectif_initial,prix_unitaire_cts) VALUES(777,CURRENT_DATE,10,100); INSERT INTO parts VALUES(777,1,10)"); err != nil {
			t.Fatal(err)
		}
	}
	return h, db
}
func fixtureToken(h *Handler) string {
	v, _ := fixtureTokens.Load(h)
	if v == nil {
		return ""
	}
	return v.(string)
}

func postAPI(h *Handler, path, body, key string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	r := httptest.NewRequest("POST", path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Idempotency-Key", key)
	r.Header.Set("Authorization", "Bearer "+fixtureToken(h))
	h.Routes().ServeHTTP(w, r)
	return w
}
func sale(t *testing.T, h *Handler, body, key string) int64 {
	t.Helper()
	w := postAPI(h, "/api/arrivages/777/ventes", body, key)
	if w.Code != 201 {
		t.Fatalf("sale: %d %s", w.Code, w.Body.String())
	}
	var r struct {
		ID int64 `json:"vente_id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &r); err != nil || r.ID < 1 {
		t.Fatalf("sale response: %s %v", w.Body.String(), err)
	}
	return r.ID
}
func TestRecordedSaleAndPaymentMetadata(t *testing.T) {
	h, db := fixture(t)
	id := sale(t, h, `{"nombre":1,"prix_unitaire_cts":100,"date_vente":"2026-10-02","notes":"audit note"}`, "sale-meta")
	var date, notes string
	if err := db.DB().QueryRow("SELECT m.survenu_le::text,v.notes FROM ventes v JOIN mouvements m ON m.id=v.mouvement_id WHERE v.id=$1", id).Scan(&date, &notes); err != nil {
		t.Fatal(err)
	}
	if date != "2026-10-02" || notes != "audit note" {
		t.Fatalf("sale metadata %q %q", date, notes)
	}
	w := postAPI(h, fmt.Sprintf("/api/ventes/%d/paiements", id), `{"montant_cts":50,"mode_paiement":"mobile_money","reference":"sample"}`, "payment-meta")
	if w.Code != 201 {
		t.Fatalf("payment %d %s", w.Code, w.Body.String())
	}
	var mode, ref string
	if err := db.DB().QueryRow("SELECT mode_paiement,reference FROM paiements WHERE vente_id=$1", id).Scan(&mode, &ref); err != nil {
		t.Fatal(err)
	}
	if mode != "mobile_money" || ref != "sample" {
		t.Fatalf("payment %q %q", mode, ref)
	}
}
func TestSaleRetryIsIdempotent(t *testing.T) {
	h, db := fixture(t)
	body := `{"nombre":1,"prix_unitaire_cts":100}`
	first := sale(t, h, body, "same-sale")
	second := sale(t, h, body, "same-sale")
	if first != second {
		t.Fatalf("retry recorded new sale: %d %d", first, second)
	}
	w := postAPI(h, "/api/arrivages/777/ventes", `{"nombre":2,"prix_unitaire_cts":100}`, "same-sale")
	if w.Code != 409 {
		t.Fatalf("conflicting replay: %d", w.Code)
	}
	var stock int
	if err := db.DB().QueryRow("SELECT vivantes FROM effectif_courant WHERE arrivage_id=777").Scan(&stock); err != nil || stock != 9 {
		t.Fatalf("stock %d %v", stock, err)
	}
}
func concurrent(t *testing.T, h *Handler, path, body string, n int) {
	t.Helper()
	start := make(chan struct{})
	var wg sync.WaitGroup
	statuses := make(chan int, n)
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			<-start
			statuses <- postAPI(h, path, body, fmt.Sprintf("op-%d", i)).Code
		}(i)
	}
	close(start)
	wg.Wait()
	close(statuses)
	accepted := 0
	for s := range statuses {
		if s == 201 {
			accepted++
		} else if s != 422 {
			t.Errorf("unexpected status %d", s)
		}
	}
	if accepted != 1 {
		t.Fatalf("expected one accepted write, got %d", accepted)
	}
}
func TestConcurrentStock(t *testing.T) {
	h, db := fixture(t)
	concurrent(t, h, "/api/arrivages/777/ventes", `{"nombre":6,"prix_unitaire_cts":100}`, 12)
	var stock int
	if err := db.DB().QueryRow("SELECT vivantes FROM effectif_courant WHERE arrivage_id=777").Scan(&stock); err != nil || stock != 4 {
		t.Fatalf("stock %d %v", stock, err)
	}
}
func TestConcurrentPayments(t *testing.T) {
	h, db := fixture(t)
	id := sale(t, h, `{"nombre":1,"prix_unitaire_cts":100}`, "sale")
	concurrent(t, h, fmt.Sprintf("/api/ventes/%d/paiements", id), `{"montant_cts":60,"mode_paiement":"especes"}`, 12)
	var due int
	if err := db.DB().QueryRow("SELECT reste_cts FROM reste_a_payer WHERE vente_id=$1", id).Scan(&due); err != nil || due != 40 {
		t.Fatalf("due %d %v", due, err)
	}
}
func TestHealthDetectsDatabaseFailure(t *testing.T) {
	h, _ := fixture(t)
	h.svc.Directory().Close()
	w := httptest.NewRecorder()
	h.Routes().ServeHTTP(w, httptest.NewRequest("GET", "/api/sante", nil))
	if w.Code != 503 {
		t.Fatalf("health with closed DB: %d", w.Code)
	}
}
func TestCashSaleRecordsPayment(t *testing.T) {
	h, db := fixture(t)
	id := sale(t, h, `{"nombre":1,"prix_unitaire_cts":100,"est_credit":false}`, "cash-sale")
	var due int
	var mode string
	if err := db.DB().QueryRow("SELECT r.reste_cts,p.mode_paiement FROM reste_a_payer r JOIN paiements p ON p.vente_id=r.vente_id WHERE r.vente_id=$1", id).Scan(&due, &mode); err != nil || due != 0 || mode != "especes" {
		t.Fatalf("cash due %d mode %s err %v", due, mode, err)
	}
}

func TestPINDisabledAndRealClientContact(t *testing.T) {
	h, _ := fixture(t)
	if w := postAPI(h, "/api/utilisateurs/moi/pin", `{"ancien_pin":"0000","nouveau_pin":"1111"}`, "pin"); w.Code != 404 {
		t.Fatalf("legacy pin endpoint %d", w.Code)
	}
	if w := postAPI(h, "/api/clients", `{"nom":"Client fictif","telephone":"000000000"}`, "phone"); w.Code != 201 {
		t.Fatalf("private phone %d %s", w.Code, w.Body)
	}
}
func TestPrivateTokenAndOrigin(t *testing.T) {
	h, _ := fixture(t)
	for _, tc := range []struct {
		token, origin, user string
		status              int
	}{
		{"", "", "", 401}, {"bad", "https://untrusted.invalid", "", 403}, {"bad", "", "2", 401}, {fixtureToken(h), "", "999", 400},
	} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("POST", "/api/arrivages", strings.NewReader("{}"))
		r.Header.Set("Authorization", "Bearer "+tc.token)
		r.Header.Set("Origin", tc.origin)
		r.Header.Set("X-User-ID", tc.user)
		h.Routes().ServeHTTP(w, r)
		if w.Code != tc.status {
			t.Errorf("want %d got %d", tc.status, w.Code)
		}
	}
}
func TestLegacyDataPreservedButInaccessible(t *testing.T) {
	h, db, _ := fixtureRaw(t)
	if err := db.SeedDemo(context.Background()); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := db.DB().QueryRow("SELECT count(*) FROM arrivages").Scan(&n); err != nil || n != 1 {
		t.Fatalf("legacy fixture %d %v", n, err)
	}
	a := registerAccount(t, h, "real@example.invalid", "")
	w := requestAs(h, "GET", "/api/arrivages", "", a.Token, "")
	if w.Code != 200 || w.Body.String() != "[]\n" {
		t.Fatalf("legacy data leaked: %s", w.Body)
	}
	if err := db.DB().QueryRow("SELECT count(*) FROM arrivages").Scan(&n); err != nil || n != 1 {
		t.Fatalf("legacy mutated %d %v", n, err)
	}
}
func TestInvalidInputRejectedWithoutSQLDetails(t *testing.T) {
	h, db := fixture(t)
	cases := []struct{ path, body string }{
		{"/api/arrivages/777/ventes", `{"nombre":1,"prix_unitaire_cts":100,"est_credit":true,"client_id":-1}`},
		{"/api/arrivages/777/ventes", `{"nombre":1,"prix_unitaire_cts":100,"date_vente":"2099-12-31"}`},
		{"/api/arrivages", `{"effectif_initial":0,"prix_unitaire_cts":100,"parts":[]}`},
		{"/api/arrivages", `{"effectif_initial":5,"prix_unitaire_cts":-1,"parts":[{"proprietaire_id":1,"effectif":5}]}`},
	}
	for i, c := range cases {
		w := postAPI(h, c.path, c.body, fmt.Sprintf("bad-%d", i))
		if w.Code != 422 {
			t.Errorf("invalid input %d got %d %s", i, w.Code, w.Body.String())
		}
		if strings.Contains(w.Body.String(), "pq:") {
			t.Fatal("leaked DB error")
		}
	}
	var count int
	if err := db.DB().QueryRow("SELECT COUNT(*) FROM ventes").Scan(&count); err != nil || count != 0 {
		t.Fatalf("invalid sale count=%d err=%v", count, err)
	}
}

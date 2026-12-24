package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

// VerifyDemo prevents an unmarked production database from being made public.
func (d *DB) VerifyDemo(ctx context.Context) error {
	var mode string
	if err := d.db.QueryRowContext(ctx, `SELECT mode FROM deployment_identity WHERE singleton=true`).Scan(&mode); err != nil {
		return fmt.Errorf("database not marked as synthetic demo: %w", err)
	}
	if mode != "demo" {
		return errors.New("database not marked as synthetic demo")
	}
	return nil
}

// SeedDemo deliberately refuses to mark any database with existing business
// records or modified initial referentials. It never copies another database.
func (d *DB) SeedDemo(ctx context.Context) error {
	return d.Tx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(18056001)`); err != nil {
			return err
		}
		var mode string
		err := tx.QueryRowContext(ctx, `SELECT mode FROM deployment_identity WHERE singleton=true`).Scan(&mode)
		if err == nil && mode == "demo" {
			return nil
		}
		if err != sql.ErrNoRows {
			return fmt.Errorf("invalid deployment identity: %w", err)
		}
		var clean bool
		err = tx.QueryRowContext(ctx, `SELECT
    NOT EXISTS(SELECT 1 FROM arrivages)
    AND NOT EXISTS(SELECT 1 FROM clients)
    AND NOT EXISTS(SELECT 1 FROM mouvements)
    AND NOT EXISTS(SELECT 1 FROM ventes)
    AND NOT EXISTS(SELECT 1 FROM paiements)
    AND NOT EXISTS(SELECT 1 FROM depenses)
    AND (SELECT COUNT(*) FROM utilisateurs)=1
    AND EXISTS(SELECT 1 FROM utilisateurs WHERE id=1 AND nom='Admin')
    AND (SELECT COUNT(*) FROM proprietaires)=2
    AND EXISTS(SELECT 1 FROM proprietaires WHERE id=1 AND nom='Maman')
    AND EXISTS(SELECT 1 FROM proprietaires WHERE id=2 AND nom='Les frères')`).Scan(&clean)
		if err != nil {
			return err
		}
		if !clean {
			return errors.New("refusing to make a non-empty or modified database public")
		}
		if _, err := tx.ExecContext(ctx, `UPDATE proprietaires SET nom='Ferme fictive A' WHERE id=1; UPDATE proprietaires SET nom='Ferme fictive B' WHERE id=2;`); err != nil {
			return err
		}
		var lot, client, mvt, vente int64
		if err := tx.QueryRowContext(ctx, `INSERT INTO arrivages(recu_le,effectif_initial,prix_unitaire_cts,notes) VALUES(CURRENT_DATE-10,100,150,'Lot fictif de démonstration') RETURNING id`).Scan(&lot); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO parts (arrivage_id,proprietaire_id,effectif_initial) VALUES($1,1,60),($1,2,40)`, lot); err != nil {
			return err
		}
		if err := tx.QueryRowContext(ctx, `INSERT INTO clients(nom) VALUES('Client fictif A') RETURNING id`).Scan(&client); err != nil {
			return err
		}
		if err := tx.QueryRowContext(ctx, `INSERT INTO mouvements(arrivage_id,type,survenu_le,nombre,saisi_par) VALUES($1,'vente',CURRENT_DATE-1,4,1) RETURNING id`, lot).Scan(&mvt); err != nil {
			return err
		}
		if err := tx.QueryRowContext(ctx, `INSERT INTO ventes(mouvement_id,client_id,nombre,prix_unit_cts,total_cts,notes) VALUES($1,$2,4,350,1400,'Vente fictive') RETURNING id`, mvt, client).Scan(&vente); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO paiements(vente_id,montant_cts,recu_le,statut,reference,saisi_par,mode_paiement) VALUES($1,700,CURRENT_DATE-1,'confirme','DEMO',1,'especes')`, vente); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO deployment_identity(singleton,mode) VALUES(true,'demo')`)
		return err
	})
}

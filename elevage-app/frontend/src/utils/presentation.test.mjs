import assert from 'node:assert/strict'
import test from 'node:test'
import { stockSummary, salesSummary, saleStatus, connectionPresentation } from './presentation.js'

test('stock summary counts only real loaded records and keeps zero stock', () => {
  assert.deepEqual(stockSummary([{vivantes:0,effectif_initial:80},{vivantes:31,effectif_initial:40}]), { lots:2, current:31, initial:120 })
  assert.deepEqual(stockSummary([]), {lots:0,current:0,initial:0})
})
test('sale summaries use integer cents and total all sales, not a filtered list', () => {
  const sales=[{TotalCts:1400,PayeCts:700,ResteCts:700},{total_cts:400,paye_cts:400,reste_cts:0}]
  assert.deepEqual(salesSummary(sales),{total:1800,paid:1100,due:700,unpaid:1,count:2})
  assert.equal(saleStatus(sales[0]),'Partiel'); assert.equal(saleStatus(sales[1]),'Soldée')
  assert.equal(saleStatus({TotalCts:500,PayeCts:0,ResteCts:500}),'À encaisser')
})
test('loading and server errors can never present a connected badge', () => {
  assert.equal(connectionPresentation({etat:'chargement'}).label,'Chargement')
  assert.equal(connectionPresentation({etat:'erreur',horsLigne:false}).label,'Service indisponible')
  assert.equal(connectionPresentation({etat:'erreur',horsLigne:true}).label,'Service inaccessible')
  assert.equal(connectionPresentation({etat:'hors_ligne'}).label,'Hors ligne')
  assert.equal(connectionPresentation({etat:'rempli'}).label,'Connecté')
})

// Panel «Imagen no disponible» (S1 final): qué referencia se muestra y cuál viaja a WhatsApp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRef, providerRef, quoteRef } from '../../../src/lib/product-ref.mjs';

test('cleanRef descarta valores que no son referencias mostrables', () => {
  for (const v of [null, undefined, '', '  ', 'null', 'undefined', 'NaN', 'none', '-']) assert.equal(cleanRef(v), null, String(v));
  assert.equal(cleanRef(' TE-647 '), 'TE-647');
  assert.equal(cleanRef(9132), '9132');
});

test('providerRef: solo la REF del proveedor; nunca el id numérico', () => {
  assert.equal(providerRef({ referencia_proveedor: 'TE-647', sourceProductId: '13536' }), 'TE-647');
  assert.equal(providerRef({ sourceProductId: '9132' }), null);
  assert.equal(providerRef({ referencia_proveedor: 'null', sourceProductId: '9132' }), null);
  assert.equal(providerRef({ reference: 'HO-185' }), 'HO-185');
  assert.equal(providerRef({}), null);
  assert.equal(providerRef(undefined), null);
});

test('quoteRef: REF si existe; si no, id del proveedor; si no, null', () => {
  assert.equal(quoteRef({ referencia_proveedor: 'TE-647', sourceProductId: '13536' }), 'TE-647');
  assert.equal(quoteRef({ sourceProductId: '9132' }), '9132');
  assert.equal(quoteRef({ slug: 'relojes-boligrafo-mini-dwell' }), null);
});

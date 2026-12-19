import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRunQueryRequest,
  extractRunQueryDocuments,
  formatFirestoreRestError,
} from './firestoreRest';

const REST_BASE =
  'https://firestore.googleapis.com/v1/projects/gen-lang-client-0963088188/databases/ai-studio-8605b552-3a89-45b0-9c00-d9801103bfce/documents';

describe('firestoreRest helpers', () => {
  it('builds a top-level :runQuery request with __name__ ordering and limit', () => {
    const req = buildRunQueryRequest(REST_BASE, 'users', { limit: 300 });
    assert.equal(req.url, `${REST_BASE}:runQuery`);
    assert.deepEqual(req.body, {
      structuredQuery: {
        from: [{ collectionId: 'users' }],
        orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
        limit: 300,
      },
    });
  });

  it('builds a paginated :runQuery request with referenceValue startAfter cursor', () => {
    const cursor =
      'projects/gen-lang-client-0963088188/databases/ai-studio-8605b552-3a89-45b0-9c00-d9801103bfce/documents/users/u_300';
    const req = buildRunQueryRequest(REST_BASE, 'users', {
      limit: 300,
      startAfterDocName: cursor,
    });
    assert.deepEqual(req.body.structuredQuery.startAt, {
      values: [{ referenceValue: cursor }],
      before: false,
    });
  });

  it('builds a nested subcollection :runQuery URL correctly', () => {
    const req = buildRunQueryRequest(REST_BASE, 'parkingListings/sp_1/slotLocks', { limit: 100 });
    assert.equal(req.url, `${REST_BASE}/parkingListings/sp_1:runQuery`);
    assert.deepEqual(req.body.structuredQuery.from, [{ collectionId: 'slotLocks' }]);
  });

  it('rejects invalid even-segment document paths when expecting a collection', () => {
    assert.throws(() => buildRunQueryRequest(REST_BASE, 'users/u_1', { limit: 10 }));
  });

  it('extracts documents from :runQuery array while ignoring readTime-only rows', () => {
    const docs = extractRunQueryDocuments([
      { readTime: '2026-12-18T14:39:51.915749Z' },
      {
        document: {
          name: 'projects/p/databases/d/documents/users/u1',
          fields: { fullName: { stringValue: 'Asha' } },
        },
      },
    ]);
    assert.equal(docs.length, 1);
    assert.equal(docs[0].name, 'projects/p/databases/d/documents/users/u1');
  });

  it('formats multiline Firestore JSON error payloads cleanly', () => {
    const raw = `{\n  "error": {\n    "code": 403,\n    "message": "Missing or insufficient permissions.",\n    "status": "PERMISSION_DENIED"\n  }\n}`;
    assert.equal(
      formatFirestoreRestError(403, raw),
      '(403 PERMISSION_DENIED): Missing or insufficient permissions.'
    );
  });
});

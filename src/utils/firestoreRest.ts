export interface FirestoreRunQueryRow {
  document?: {
    name?: string;
    fields?: Record<string, Record<string, unknown>>;
  };
  readTime?: string;
}

export interface FirestoreRunQueryDocument {
  name: string;
  fields?: Record<string, Record<string, unknown>>;
}

export function buildRunQueryRequest(
  restBase: string,
  collectionPath: string,
  options: {
    limit: number;
    startAfterDocName?: string;
  }
): {
  url: string;
  body: {
    structuredQuery: {
      from: Array<{ collectionId: string }>;
      orderBy: Array<{ field: { fieldPath: string }; direction: 'ASCENDING' | 'DESCENDING' }>;
      limit: number;
      startAt?: {
        values: Array<{ referenceValue: string }>;
        before: boolean;
      };
    };
  };
} {
  const cleanBase = restBase.replace(/\/+$/, '');
  const segments = collectionPath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0 || segments.length % 2 === 0) {
    throw new Error(`Invalid Firestore collection path: "${collectionPath}"`);
  }

  const collectionId = segments[segments.length - 1];
  const parentPath = segments.slice(0, -1).join('/');
  const url = parentPath ? `${cleanBase}/${parentPath}:runQuery` : `${cleanBase}:runQuery`;

  const structuredQuery: {
    from: Array<{ collectionId: string }>;
    orderBy: Array<{ field: { fieldPath: string }; direction: 'ASCENDING' | 'DESCENDING' }>;
    limit: number;
    startAt?: {
      values: Array<{ referenceValue: string }>;
      before: boolean;
    };
  } = {
    from: [{ collectionId }],
    orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
    limit: Math.max(1, Math.min(1000, Math.floor(options.limit))),
  };

  if (options.startAfterDocName) {
    structuredQuery.startAt = {
      values: [{ referenceValue: options.startAfterDocName }],
      before: false,
    };
  }

  return {
    url,
    body: { structuredQuery },
  };
}

export function extractRunQueryDocuments(
  rows: unknown
): FirestoreRunQueryDocument[] {
  if (!Array.isArray(rows)) return [];
  const docs: FirestoreRunQueryDocument[] = [];
  for (const row of rows as FirestoreRunQueryRow[]) {
    if (row && row.document && typeof row.document.name === 'string' && row.document.name) {
      docs.push({
        name: row.document.name,
        fields: row.document.fields,
      });
    }
  }
  return docs;
}

export function formatFirestoreRestError(status: number, rawBody: string): string {
  const trimmed = rawBody.trim();
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { status?: string; message?: string };
      };
      const apiStatus = parsed?.error?.status;
      const apiMessage = parsed?.error?.message;
      if (apiStatus && apiMessage) {
        return `(${status} ${apiStatus}): ${apiMessage}`;
      }
      if (apiMessage) {
        return `(${status}): ${apiMessage}`;
      }
    } catch {
      // Fall back to collapsed raw text
    }
    const collapsed = trimmed.replace(/\s+/g, ' ').slice(0, 320);
    return `(${status}): ${collapsed}`;
  }
  return `(${status})`;
}

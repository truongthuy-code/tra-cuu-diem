import { auth } from './firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getFriendlyFirestoreError(
  error: unknown,
  fallbackMessage: string
): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  let innerMessage = raw;

  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error) innerMessage = parsed.error;
    } catch {
      // keep raw
    }
  }

  const lower = innerMessage.toLowerCase();
  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    return 'Chưa có quyền truy cập Firestore. Vui lòng cập nhật nội dung file firestore.rules trong Firebase Console (Firestore Database → Rules).';
  }
  if (lower.includes('failed-precondition') || lower.includes('requires an index')) {
    return 'Cơ sở dữ liệu Firestore đang thiếu chỉ mục truy vấn. Vui lòng kiểm tra Console Firebase.';
  }
  if (lower.includes('unavailable') || lower.includes('client is offline')) {
    return 'Không thể kết nối đến Firebase Firestore. Vui lòng kiểm tra mạng hoặc cấu hình dự án Firebase.';
  }
  if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
    return 'Dự án Firebase đã vượt hạn mức truy cập trong ngày. Vui lòng thử lại sau.';
  }

  return innerMessage && !innerMessage.startsWith('{')
    ? innerMessage
    : fallbackMessage;
}

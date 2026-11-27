/**
 * tRPC 바닐라 클라이언트(약 5 kB gzip). 첫 화면 묶음에 넣지 않도록 `WmsRpc`가 처음 쓸 때 `import()`로 받습니다.
 */
import type { AppRouter } from '@sog/wms-api/trpc';
import { createTRPCClient, httpLink, splitLink, type TRPCClient } from '@trpc/client';

/** 실제 서버의 tRPC 주소(Worker·로컬 실제 서버의 `fetchRequestHandler`) */
export const RPC_URL = '/api/trpc';

/**
 * 묶음 요청(httpBatchLink)을 쓰지 않습니다(호출 하나가 요청 하나). 떠날 때(`presence.leave`)는 탭을 닫는 중에도
 * 끝나도록 keepalive로, 나머지는 저장하지 않게(no-store) 보냅니다.
 */
export function createRpcClient(headers: () => Record<string, string>): TRPCClient<AppRouter> {
  return createTRPCClient<AppRouter>({
    links: [
      splitLink({
        condition: (op) => op.path === 'presence.leave',
        true: httpLink({
          url: RPC_URL,
          headers,
          fetch: (url, init) => send(url, init, { keepalive: true }),
        }),
        false: httpLink({
          url: RPC_URL,
          headers,
          fetch: (url, init) => send(url, init, { cache: 'no-store' }),
        }),
      }),
    ],
  });
}

/** tRPC 응답 모양(`result` 또는 `error`가 있는 객체)인지 */
function isRpcBody(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && ('result' in value || 'error' in value);
  } catch {
    return false;
  }
}

/** httpLink가 넘기는 fetch 인자 */
type FetchArgs = Parameters<NonNullable<Parameters<typeof httpLink>[0]['fetch']>>;

/**
 * 요청을 보내고 응답 본문까지 읽습니다(기한 신호는 본문을 다 읽을 때까지 걸림). tRPC 응답이 아니면(정적 배포의 404,
 * DB를 붙이지 않은 옛 배포의 503 등) 상태 코드를 담은 tRPC 오류로 바꿔, 부른 쪽이 상태로 모드를 고르게 합니다.
 */
async function send(url: FetchArgs[0], init: FetchArgs[1], extra: RequestInit): Promise<Response> {
  const response = await fetch(url, { ...init, ...extra });
  const text = await response.text();
  if (isRpcBody(text)) {
    return new Response(text, { status: response.status, headers: response.headers });
  }
  return Response.json(
    {
      error: {
        code: -32603,
        message: 'tRPC 응답이 아닙니다.',
        data: { httpStatus: response.status, reason: null },
      },
    },
    { status: response.status },
  );
}

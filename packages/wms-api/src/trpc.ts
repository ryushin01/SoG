/**
 * 실시간 반영·접속 표시·상태 확인의 tRPC 라우터. Worker(`cloudflare.ts`)와 로컬 실제 서버(`api.ts`)가 같은 라우터를
 * `fetchRequestHandler`로 `/api/trpc/*`에 둡니다. 앱(`@sog/wms-client`)은 이 파일의 `AppRouter` 타입만 가져옵니다
 * (Node 전용 모듈을 가져오지 않음).
 *
 * 무료 한도(Worker 요청·Hyperdrive 쿼리 하루 10만)를 지키려고 묶음 요청(batch)을 받지 않습니다. 호출 하나가 요청
 * 하나이고, 실시간 반영 한 번은 지금처럼 쿼리 하나입니다.
 */
import type { Health, LiveRequest, LiveResponse } from '@sog/domain';
import { liveRequestSchema, presenceLeaveRequestSchema } from '@sog/domain/requests';
import { initTRPC, TRPCError } from '@trpc/server';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';

export const RPC_ENDPOINT = '/api/trpc';

const MAX_BODY_BYTES = 64 * 1024;

/** 실제 서버에 닿지 않는 이유. 공개 데모의 DB 끊김(`DB_UNAVAILABLE`)이면 앱이 데모 데이터로 대신 보여 주며 알립니다. */
export type UnavailableReason = 'DB_UNAVAILABLE' | 'NETWORK';

const UNAVAILABLE_MESSAGE: Record<UnavailableReason, string> = {
  DB_UNAVAILABLE: 'DB에 연결할 수 없어 브라우저 안 데모 서버로 보여 줍니다.',
  NETWORK: '이 배포에는 DB가 연결되어 있지 않습니다.',
};

/** 503의 이유를 오류 응답의 `data.reason`으로 싣기 위한 원인 */
class Unavailable extends Error {
  constructor(readonly reason: UnavailableReason) {
    super(UNAVAILABLE_MESSAGE[reason]);
  }
}

/** 실제 서버에 닿지 않으면 던집니다(503). */
export function unavailable(reason: UnavailableReason): TRPCError {
  return new TRPCError({
    code: 'SERVICE_UNAVAILABLE',
    message: UNAVAILABLE_MESSAGE[reason],
    cause: new Unavailable(reason),
  });
}

/** 로그인한 사용자의 실시간 반영·접속 표시 처리(업무 서버와 같은 DB) */
export interface RpcService {
  /** 토큰의 사용자 ID. 맞지 않거나 만료됐으면 null */
  authenticate(token: string | null): Promise<string | null>;
  live(userId: string, input: LiveRequest): Promise<LiveResponse>;
  leave(userId: string, tabId: string): Promise<void>;
}

export interface RpcContext {
  /** Authorization: Bearer 토큰 */
  token: string | null;
  /** 실제 서버에 닿으면 null, 닿지 않으면 그 이유 */
  health(): Promise<UnavailableReason | null>;
  /** 처음 쓸 때 엽니다(상태 확인은 업무 서버·DB 준비를 기다리지 않게). */
  service(): Promise<RpcService>;
}

const t = initTRPC.context<RpcContext>().create({
  // Worker에는 NODE_ENV가 없어 개발 모드로 보고 오류 응답에 스택을 실을 수 있으므로 끕니다.
  isDev: false,
  errorFormatter({ shape, error }) {
    // 처리하지 못한 오류(DB 오류 등)의 문구는 밖에 보이지 않습니다(서버 기록에만 남김).
    const internal = error.code === 'INTERNAL_SERVER_ERROR';
    return {
      code: shape.code,
      message: internal ? '서버에서 문제가 생겼습니다.' : shape.message,
      data: {
        code: shape.data.code,
        httpStatus: shape.data.httpStatus,
        path: shape.data.path,
        reason: error.cause instanceof Unavailable ? error.cause.reason : null,
      },
    };
  },
});

/** 변경 피드·접속 표시는 로그인한 사용자만 씁니다. 사용자는 본문이 아니라 토큰으로 정합니다. */
const signedIn = t.procedure.use(async ({ ctx, next }) => {
  const service = await ctx.service();
  const userId = await service.authenticate(ctx.token);
  if (!userId) throw new TRPCError({ code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' });
  return next({ ctx: { service, userId } });
});

export const appRouter = t.router({
  /**
   * 상태 확인. 실제 서버면 `{ mode: 'remote' }`, 공개 데모에서 DB가 끊겼으면 503과 `reason: 'DB_UNAVAILABLE'`,
   * DB를 붙이지 않은 배포면 503과 `reason: 'NETWORK'`.
   */
  health: t.procedure.query(async ({ ctx }) => {
    const down = await ctx.health();
    if (down) throw unavailable(down);
    return { mode: 'remote' } satisfies Health;
  }),
  /**
   * 실시간 반영 한 번: 내 접속 신호를 남기고, 놓친 변경·지금 접속자·새 순번을 쿼리 하나로 돌려줍니다.
   * `after`가 null이면(처음 연결) 마지막 순번만 알려 주고 그 뒤부터 이어 받게 합니다.
   */
  live: signedIn
    .input(liveRequestSchema())
    .mutation(({ ctx, input }) => ctx.service.live(ctx.userId, input)),
  presence: t.router({
    /** 떠날 때 다음 차례를 기다리지 않고 바로 지웁니다. 자기 탭만 지웁니다. */
    leave: signedIn.input(presenceLeaveRequestSchema()).mutation(async ({ ctx, input }) => {
      await ctx.service.leave(ctx.userId, input.tabId);
      return null;
    }),
  }),
});

export type AppRouter = typeof appRouter;

function bearer(request: Request): string | null {
  const raw = request.headers.get('authorization');
  const token = raw?.startsWith('Bearer ') ? raw.slice(7).trim() : null;
  return token || null;
}

/** `/api/trpc/*` 요청을 처리합니다. 응답은 저장하지 않게(no-store) 합니다. */
export async function handleRpc(
  request: Request,
  context: Pick<RpcContext, 'health' | 'service'>,
): Promise<Response> {
  // 본문 크기를 먼저 확인합니다(fetch 어댑터에는 상한이 없음).
  let req = request;
  let tooLarge = false;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const raw = await request.text();
    tooLarge = raw.length > MAX_BODY_BYTES;
    req = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      body: tooLarge ? '' : raw,
    });
  }
  return fetchRequestHandler({
    endpoint: RPC_ENDPOINT,
    req,
    router: appRouter,
    allowBatching: false,
    createContext: () => {
      if (tooLarge)
        throw new TRPCError({ code: 'PAYLOAD_TOO_LARGE', message: '요청 본문이 너무 큽니다.' });
      return { ...context, token: bearer(request) };
    },
    responseMeta: () => ({ headers: { 'Cache-Control': 'no-store' } }),
    onError: ({ error, path }) => {
      if (error.code === 'INTERNAL_SERVER_ERROR')
        console.error(`[sog] 처리하지 못한 오류: tRPC ${path ?? ''}`, error.cause ?? error);
    },
  });
}

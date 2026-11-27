import { inject, Injectable } from '@angular/core';
import { check, rpcErrorDataSchema, type RpcErrorData } from '@sog/domain';
import type { AppRouter } from '@sog/wms-api/trpc';
import type { TRPCClient } from '@trpc/client';
import { AuthSession } from './auth';

/**
 * 실제 서버의 tRPC 연결(상태 확인·실시간 반영·접속 표시). 업무 API는 지금처럼 HttpClient로 부릅니다.
 * - 묶음 요청(httpBatchLink)을 쓰지 않습니다. 호출 하나가 요청 하나여서 Worker·Hyperdrive 무료 한도 계산이 그대로입니다.
 * - 토큰은 Authorization 헤더로 보내고, 응답은 저장하지 않게(no-store) 받습니다.
 * - 떠날 때(`presence.leave`)는 탭을 닫는 중에도 끝나도록 keepalive로 보냅니다.
 * - 클라이언트 코드는 처음 부를 때 따로 나눈 조각으로 받습니다(첫 화면 묶음 예산). 받지 못하면(연결 끊김) 다음에 다시 받습니다.
 */
@Injectable({ providedIn: 'root' })
export class WmsRpc {
  private readonly auth = inject(AuthSession);
  private clientPromise: Promise<TRPCClient<AppRouter>> | null = null;

  client(): Promise<TRPCClient<AppRouter>> {
    this.clientPromise ??= import('./rpc-client')
      .then(({ createRpcClient }) => createRpcClient(() => this.headers()))
      .catch((error: unknown) => {
        this.clientPromise = null;
        throw error;
      });
    return this.clientPromise;
  }

  private headers(): Record<string, string> {
    const token = this.auth.token();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }
}

/**
 * 실패한 호출(`TRPCClientError`)의 HTTP 상태와 이유. tRPC 응답이 아니었으면(API가 없는 정적 배포의 404 화면 등)
 * 상태만, 연결이 안 됐거나 기한이 지났으면 null입니다. 클라이언트 조각을 가져오지 않도록 모양으로 확인합니다.
 */
export function rpcFailure(error: unknown): RpcErrorData | null {
  if (!(error instanceof Error) || error.name !== 'TRPCClientError' || !('data' in error))
    return null;
  const data = check(rpcErrorDataSchema(), error.data);
  return data.ok ? data.value : null;
}

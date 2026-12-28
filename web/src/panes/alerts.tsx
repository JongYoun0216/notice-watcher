import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, InformationCircleIcon, Mail01Icon, Message01Icon, Tick01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { api, clearPassword, type AppState } from "@/lib/api";

interface AlertsProps {
  data: AppState;
  busy: string | null;
  run: (key: string, fn: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  onCheckAll: () => void;
  onLogout: () => void;
}

export function Alerts({ data, busy, run, refresh, notify, onCheckAll, onLogout }: AlertsProps) {
  const k = data.kakao;
  const kakaoStatus = !k.available
    ? "서버에 카카오 앱 키가 아직 없습니다. 설치 안내의 카카오 단계를 따라 주세요."
    : k.connected
      ? `연결되어 있습니다.${k.expires ? ` 요약을 받는 동안 자동으로 연장됩니다 (현재 ${new Date(k.expires).toLocaleDateString("ko-KR")}까지).` : ""}`
      : "아직 연결하지 않았습니다.";

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="group/card relative flex flex-col gap-3 overflow-hidden rounded-xl border border-border/40 bg-background/50 p-4">
          <div className="flex items-center gap-2">
            <HugeiconsIcon icon={Message01Icon} size={16} className="text-primary" />
            <span className="text-sm font-medium leading-tight text-foreground">텔레그램</span>
            {data.telegram && <HugeiconsIcon icon={Tick01Icon} size={14} className="ml-auto text-emerald-500" />}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs leading-snug text-foreground/80">새 글이 올라오면 바로 알림</span>
            <span className="text-xs leading-snug text-muted-foreground">
              {data.telegram ? "연결되어 있습니다." : "서버에 텔레그램 봇 정보가 아직 없습니다. 설치 안내의 텔레그램 단계를 따라 주세요."}
            </span>
          </div>
          <Button
            size="sm" variant="primary" className="mt-auto w-fit" disabled={!data.telegram || busy === "tg"}
            onClick={() => run("tg", async () => { await api("/test/telegram", "POST"); notify("텔레그램으로 보냈습니다."); })}
          >
            <HugeiconsIcon icon={Add01Icon} size={10} strokeWidth={3} />
            {busy === "tg" ? "보내는 중" : "시험 메시지"}
          </Button>
        </div>

        <div className="group/card relative flex flex-col gap-3 overflow-hidden rounded-xl border border-border/40 bg-background/50 p-4">
          <div className="flex items-center gap-2">
            <HugeiconsIcon icon={Mail01Icon} size={16} className="text-primary" />
            <span className="text-sm font-medium leading-tight text-foreground">카카오톡</span>
            {k.connected && <HugeiconsIcon icon={Tick01Icon} size={14} className="ml-auto text-emerald-500" />}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs leading-snug text-foreground/80">매일 오후 4시 이후 하루 요약</span>
            <span className="text-xs leading-snug text-muted-foreground">{kakaoStatus}</span>
          </div>
          <div className="mt-auto flex flex-wrap gap-2">
            {k.available && !k.connected && (
              <Button
                size="sm" variant="primary" disabled={busy === "kakao"}
                onClick={() => run("kakao", async () => { location.href = (await api<{ url: string }>("/kakao/start", "POST")).url; })}
              >
                <HugeiconsIcon icon={Add01Icon} size={10} strokeWidth={3} />
                카카오톡 연결
              </Button>
            )}
            {k.connected && (
              <>
                <Button
                  size="sm" variant="primary" disabled={busy === "kakao"}
                  onClick={() => run("kakao", async () => { await api("/test/kakao", "POST"); notify("카카오톡 나와의 채팅으로 보냈습니다."); })}
                >
                  <HugeiconsIcon icon={Add01Icon} size={10} strokeWidth={3} />
                  {busy === "kakao" ? "보내는 중" : "시험 메시지"}
                </Button>
                <Button size="sm" variant="danger" onClick={() => run("kakao-off", async () => { await api("/kakao", "DELETE"); await refresh(); })}>연결 끊기</Button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-border/30 bg-muted/20 p-3">
        <div className="rounded-md border border-border/40 bg-background p-1 px-1.5">
          <HugeiconsIcon icon={InformationCircleIcon} size={12} className="text-muted-foreground" />
        </div>
        <span className="text-xs text-muted-foreground">카카오톡 나에게 보내기는 메모용이라 휴대폰 알림이 울리지 않습니다.</span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/30 bg-muted/20 p-3">
        <span className="text-xs font-medium text-muted-foreground">새 글은 한 시간마다 자동으로 확인합니다.</span>
        <div className="flex gap-2">
          <Button size="sm" disabled={busy === "run" || !data.sites.length} onClick={onCheckAll}>{busy === "run" ? "확인 중" : "모든 사이트 지금 확인"}</Button>
          {data.locked && <Button size="sm" onClick={() => { clearPassword(); onLogout(); }}>로그아웃</Button>}
        </div>
      </div>
    </div>
  );
}

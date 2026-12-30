import React from "react";
import { motion, AnimatePresence, LayoutGroup } from "motion/react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/logo";

export interface SidebarTab {
  id: string;
  label: string;
  icon: IconSvgElement;
  badge?: string;
  header: string;
  description: string;
  /** 목차에서 묶음이 바뀌는 자리에 작은 제목을 넣는다 */
  group?: string;
  /** 주의가 필요한 항목(수집 오류 등)에 점을 찍는다 */
  alert?: boolean;
}

interface SidebarLayoutProps {
  brand: string;
  status?: React.ReactNode;
  tabs: SidebarTab[];
  activeId: string;
  onSelect: (id: string) => void;
  children: React.ReactNode;
}

/**
 * 왼쪽 목차 + 오른쪽 내용으로 화면 전체를 쓰는 틀.
 * BentoCard에서 목차(움직이는 선택 표시, 배지)와 제목·설명·내용 전환 구조만 가져왔다.
 */
export function SidebarLayout({ brand, status, tabs, activeId, onSelect, children }: SidebarLayoutProps) {
  const activeTab = tabs.find((t) => t.id === activeId) ?? tabs[0];

  return (
    <div className="min-h-dvh bg-background antialiased md:grid md:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="sticky top-0 z-30 flex flex-col border-b border-border/60 bg-background md:h-dvh md:border-b-0 md:border-r">
        <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-4 md:pt-7">
          <span className="flex items-center gap-2 text-base font-extrabold tracking-tight text-foreground">
            <Logo className="shrink-0" />
            {brand}
          </span>
          {status && <span className="text-xs tabular-nums text-muted-foreground">{status}</span>}
        </div>

        <nav
          aria-label="목차"
          className="no-scrollbar flex gap-1 overflow-x-auto p-2 md:flex-1 md:flex-col md:overflow-y-auto md:overflow-x-hidden md:p-3"
        >
          <LayoutGroup>
            {tabs.map((tab, i) => {
              const isActive = activeTab.id === tab.id;
              const startsGroup = tab.group && tab.group !== tabs[i - 1]?.group;

              return (
                <React.Fragment key={tab.id}>
                  {startsGroup && (
                    <span className="hidden px-3 pb-1 pt-5 text-[11px] font-semibold tracking-wider text-muted-foreground/70 md:block">
                      {tab.group}
                    </span>
                  )}
                  <button
                    onClick={() => onSelect(tab.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "relative flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
                      isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <HugeiconsIcon icon={tab.icon} size={17} className="relative z-20 shrink-0" />
                    <span className="relative z-20 max-w-44 truncate font-medium">{tab.label}</span>
                    {tab.alert && <span className="relative z-20 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" title="수집 오류" />}
                    {tab.badge && (
                      <span
                        className={cn(
                          "relative z-20 ml-auto rounded-md px-1.5 py-0.5 text-[11px] leading-none tabular-nums transition-all",
                          isActive
                            ? "border border-primary/20 bg-primary/10 text-primary"
                            : "border border-transparent bg-muted text-muted-foreground",
                        )}
                      >
                        {tab.badge}
                      </span>
                    )}

                    {isActive && (
                      <motion.div
                        layoutId="sidebar-pill"
                        className="absolute left-0 z-30 h-4 w-[2px] rounded-full border border-primary/20 bg-primary"
                        transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                      />
                    )}
                    {isActive && (
                      <motion.div
                        layoutId="backgroundIndicator"
                        className="absolute inset-0 rounded-xl border border-border/40 bg-muted"
                        transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                      />
                    )}
                  </button>
                </React.Fragment>
              );
            })}
          </LayoutGroup>
        </nav>
      </aside>

      <main className="relative min-w-0 px-4 pb-24 pt-6 sm:px-8 md:px-10 md:pt-9">
        <header className="mb-6 flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{activeTab.header}</h1>
          <p className="text-sm text-muted-foreground">{activeTab.description}</p>
        </header>

        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={activeTab.id}
            initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -8, filter: "blur(4px)" }}
            transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

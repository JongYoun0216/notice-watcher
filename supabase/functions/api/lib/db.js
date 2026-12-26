// q(sql, params) 하나만 쓰는 얇은 연결. 로컬 시험에서는 같은 모양의 PGlite 연결로 바꿔 끼운다.
export async function connectPostgres(url) {
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, { prepare: false, max: 2, idle_timeout: 20 });
  return {
    q: (text, params = []) => sql.unsafe(text, params),
    // 여러 문장을 한 번에 실행한다 (구조 만들기용)
    exec: (text) => sql.unsafe(text).simple(),
  };
}

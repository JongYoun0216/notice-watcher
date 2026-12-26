// 서버 함수 주소. 배포할 때 아래 주소의 PROJECT 부분을 Supabase 프로젝트 ID로 바꾼다.
window.API_URL = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "/api"
  : "https://PROJECT.supabase.co/functions/v1/api";

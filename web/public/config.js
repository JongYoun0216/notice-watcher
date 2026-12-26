// 서버 함수 주소. 내 PC에서 열면 내 PC의 서버를, 배포된 화면에서는 Supabase 서버를 쓴다.
window.API_URL = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "/api"
  : "https://miwmjeqzihjghhnfviuq.supabase.co/functions/v1/api";

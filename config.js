// ===== 학급 퍼포먼스 대회 심사 앱 설정 =====
// 1) Firebase 콘솔 > 프로젝트 설정 > 내 앱(웹) 에서 복사한 값을 아래 firebase 에 붙여넣으세요.
//    비워 두면 "데모 모드"(이 기기 브라우저 안에서만 저장)로 동작합니다.
// 2) adminPin 은 관리자 화면 비밀번호입니다. 꼭 바꿔 주세요.

window.APP_CONFIG = {
  firebase: {
    apiKey: "AIzaSyBT8xC5fJHqknqFaYOvVNNHxv5YHYrA_uQ",
    authDomain: "performance-30b07.firebaseapp.com",
    databaseURL: "https://performance-30b07-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "performance-30b07",
    storageBucket: "performance-30b07.firebasestorage.app",
    messagingSenderId: "312252188146",
    appId: "1:312252188146:web:f85a53f54c624c101d976b"
  },

  adminPin: "2357",

  // QR 코드에 들어갈 사이트 주소
  siteUrl: "https://huinique11-dot.github.io/performance/",

  title: "학급 퍼포먼스 대회",
  subtitle: "12월 30일(수) 4·5·6교시 · 연나래관",

  // 심사기준 (합계 100점). 버튼은 min~max 사이를 step 간격으로 만듭니다.
  criteria: [
    { id: "c1", name: "완성도", max: 40, min: 22, step: 2,
      desc: "안무·노래가 잘 맞는가, 실수 없이 끝까지 해냈는가" },
    { id: "c2", name: "단합·참여도", max: 30, min: 21, step: 1,
      desc: "반 전체가 함께 참여하는가, 호흡이 맞는가" },
    { id: "c3", name: "창의성·표현력", max: 30, min: 21, step: 1,
      desc: "아이디어·구성, 표정·에너지·무대 매너, 의상·소품 연출" }
  ],

  // 동점일 때 먼저 비교할 기준
  tieBreak: "c2",

  // 순위별 시상 (위에서부터 순서대로 배정)
  awards: [
    { name: "대상", count: 1, prize: "20만 원" },
    { name: "금상", count: 1, prize: "15만 원" },
    { name: "은상", count: 1, prize: "13만 원" },
    { name: "동상", count: 6, prize: "각 10만 원" }
  ],

  // 처음 '기본값으로 초기화'할 때 들어가는 학급 수
  classCount: 9,
  grade: 3
};

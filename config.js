// ===== 학급 퍼포먼스 대회 · 영상대회 심사 앱 설정 =====
// 관리자 코드는 이 파일에 적지 않습니다. 각 대회 관리자 화면에서 처음 한 번 정하며, Firebase 안의 아무도 읽을 수 없는 곳에 저장됩니다.
// 심사기준을 바꿀 때 기준 id(c1·c2·c3)와 배점(max)을 바꾸면 tools/make_rules.py 도 같이 고치고 규칙을 다시 게시해야 합니다.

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

  // QR 코드에 들어갈 사이트 주소
  siteUrl: "https://huinique11-dot.github.io/performance/",

  grade: 3,
  classCount: 9,
  schoolTitle: "3학년 학급 대회",

  contests: {
    perf: {
      title: "학급 퍼포먼스 대회",
      subtitle: "12월 30일(수) 4·5·6교시 · 연나래관",
      short: "퍼포먼스",
      color: "#c8432f", colorDark: "#9e2f1f", colorSoft: "#f1e3df",
      nowLabel: "지금 무대", actLabel: "무대",
      judgeHint: "반이 무대에 오르면 화면이 그 반으로 자동 이동합니다.",
      fileNote: "음원 파일은 12/28(월)까지 김휘영 선생님께 따로 제출!",
      titleLabel: "공연 제목 / 곡명",
      titlePh: "예) 'Dynamite' + 'Hype Boy' 메들리",
      descPh: "예) 1년 동안의 추억을 담아 반 전원이 함께 만든 무대입니다. 중간에 담임 선생님과의 깜짝 무대가 있어요!",
      criteria: [
        { id: "c1", name: "완성도", max: 40, min: 22, step: 2, desc: "안무·노래가 잘 맞는가, 실수 없이 끝까지 해냈는가" },
        { id: "c2", name: "단합·참여도", max: 30, min: 21, step: 1, desc: "반 전체가 함께 참여하는가, 호흡이 맞는가" },
        { id: "c3", name: "창의성·표현력", max: 30, min: 21, step: 1, desc: "아이디어·구성, 표정·에너지·무대 매너, 의상·소품 연출" }
      ],
      tieBreak: "c2",
      overtimePerMin: 1, // 시간 초과 1분마다 감점
      awards: [
        { name: "대상", count: 1, prize: "20만 원" },
        { name: "금상", count: 1, prize: "15만 원" },
        { name: "은상", count: 1, prize: "13만 원" },
        { name: "동상", count: 6, prize: "각 10만 원", present: false } // 발표 화면에는 올리지 않음
      ]
    },
    video: {
      title: "학급 영상대회",
      subtitle: "12월 31일(목) 3·4교시 · 연나래관 · '중3은 아름다워!'",
      short: "영상",
      googleForm: false, // 영상대회는 구글폼 없이 관리자가 학급 정보를 직접 입력
      color: "#2453a6", colorDark: "#1a3d7c", colorSoft: "#e1e8f5",
      nowLabel: "지금 상영", actLabel: "상영",
      judgeHint: "반 영상이 상영되면 화면이 그 반으로 자동 이동합니다.",
      fileNote: "영상 파일은 12/28(월)까지 민준영 선생님께 따로 제출!",
      titleLabel: "영상 제목",
      titlePh: "예) 우리들의 마지막 겨울",
      descPh: "예) 입학식부터 수학여행, 체육대회까지 3년의 추억을 담았습니다. 담임 선생님께 드리는 편지가 들어 있어요!",
      criteria: [
        { id: "c1", name: "주제 적합성", max: 30, min: 21, step: 1, desc: "졸업·성장·추억이 잘 전달되는지, 반만의 고유한 이야기가 담겼는지" },
        { id: "c2", name: "구성 및 완성도", max: 30, min: 21, step: 1, desc: "도입-전개-마무리 흐름, 러닝타임 내 밀도, 끝까지 보게 되는 완성도" },
        { id: "c3", name: "창의성", max: 20, min: 11, step: 1, desc: "단순 사진 슬라이드를 넘어선 시도 (인터뷰, 브이로그, 미니드라마, 패러디 등)" },
        { id: "c4", name: "참여도", max: 20, min: 11, step: 1, desc: "반 학생들이 많이 등장하는지, 다양한 학생이 결과물에 보이는지" }
      ],
      tieBreak: "c1",
      overtimePerMin: 1,
      awards: [
        { name: "최우수상", count: 1, prize: "10만 원" },
        { name: "우수상", count: 1, prize: "7만 원" },
        { name: "장려상", count: 7, prize: "각 5만 원" }
      ]
    }
  }
};

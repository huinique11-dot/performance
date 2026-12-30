"""database.rules.json 생성기: python3 tools/make_rules.py
대회(perf=퍼포먼스, video=영상)마다 같은 규칙을 만든다."""
import json, os

CONTESTS = ["perf", "video"]
# config.js 의 대회별 criteria max 와 같아야 함
MAXES = {
    "perf": {"c1": 40, "c2": 30, "c3": 30},
    "video": {"c1": 30, "c2": 30, "c3": 20, "c4": 20},
}


def contest_rules(c):
    MAX = MAXES[c]
    SA = f"root.child('{c}/sessions').child(auth.uid).child('admin')"
    SES = f"root.child('{c}/sessions').child(auth.uid).child('judge')"
    ADMIN = f"(auth != null && {SA}.child('key').val() === root.child('{c}/secret/admin').val())"
    JUDGE = (f"(auth != null && {SES}.child('jid').val() === $jid"
             f" && {SES}.child('key').val() === root.child('{c}/secret/keys').child($jid).val()"
             f" && root.child('{c}/binds').child($jid).val() === auth.uid)")
    # 전체 점수 읽기: 유효한 심사위원 세션이고, 합계 보기 권한(부장, pub/judges/<jid>/head)이 있거나
    # 관리자가 채점을 마감했을 때(pub/live/locked). 마감 전에는 다른 심사위원 점수를 읽을 수 없다
    HJ = f"{SES}.child('jid').val()"
    HEAD = (f"(auth != null && {SES}.child('jid').isString()"
            f" && {SES}.child('key').val() === root.child('{c}/secret/keys').child({HJ}).val()"
            f" && root.child('{c}/binds').child({HJ}).val() === auth.uid"
            f" && (root.child('{c}/pub/judges').child({HJ}).child('head').val() === true"
            f" || root.child('{c}/pub/live/locked').val() === true))")
    strlen = lambda p, n: f"newData.child('{p}').isString() && newData.child('{p}').val().length <= {n}"
    num = lambda p, hi: f"newData.child('{p}').isNumber() && newData.child('{p}').val() >= 0 && newData.child('{p}').val() <= {hi}"
    no_other = {"$other": {".validate": False}}
    return {
        "pub": {
            ".read": True, ".write": ADMIN,
            # 관리자가 고치는 심사항목: list/c1..c6 {name, max, min, step, desc}, tie = 동점 기준 항목
            "crit": {
                "list": {"$k": {
                    ".validate": "$k.matches(/^c[1-6]$/) && newData.hasChildren(['name', 'max', 'min', 'step'])",
                    "name": {".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 20"},
                    "desc": {".validate": "newData.isString() && newData.val().length <= 150"},
                    "max": {".validate": "newData.isNumber() && newData.val() % 1 === 0 && newData.val() >= 1 && newData.val() <= 100"},
                    "min": {".validate": "newData.isNumber() && newData.val() % 1 === 0 && newData.val() >= 0 && newData.val() <= newData.parent().child('max').val()"},
                    "step": {".validate": "newData.isNumber() && newData.val() % 1 === 0 && newData.val() >= 1 && newData.val() <= 20"},
                    "$other": {".validate": False},
                }},
                "tie": {".validate": "newData.isString() && newData.parent().child('list').child(newData.val()).exists()"},
                "$other": {".validate": False},
            },
            "adminSet": {".write": "auth != null && !data.exists()", ".validate": "newData.isBoolean()"},
            # 관리자 공지: 심사위원 화면에 뜨는 글 (200자까지)
            "notice": {".validate": "newData.hasChildren(['text', 'ts']) && newData.child('text').isString() && newData.child('text').val().length >= 1 && newData.child('text').val().length <= 200 && newData.child('ts').isNumber()",
                       "text": {}, "ts": {}, "$other": {".validate": False}},
            # 시간 초과 감점(분): 0~30 정수
            "penalty": {"$cid": {".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 30 && newData.val() % 1 === 0"}},
        },
        "secret": {
            ".read": ADMIN, ".write": ADMIN,
            "admin": {".write": "auth != null && !data.exists()",
                      ".validate": "newData.isString() && newData.val().length >= 8 && newData.val().length <= 64"},
            "keys": {"$jid": {".validate": "newData.isString() && newData.val().length >= 8 && newData.val().length <= 32"}},
            # 구글폼 응답 시트(웹에 게시한 CSV) 주소와 구글폼 주소: 관리자만 읽고 씀
            "sheet": {".validate": "newData.isString() && newData.val().length <= 600 && newData.val().beginsWith('https://docs.google.com/')"},
            "form": {".validate": "newData.isString() && newData.val().length <= 300 && (newData.val().beginsWith('https://docs.google.com/forms/') || newData.val().beginsWith('https://forms.gle/'))"},
            **no_other,
        },
        # 한 기기가 관리자와 심사위원을 동시에 할 수 있도록 역할별로 따로 저장
        "sessions": {"$uid": {
            ".read": "auth != null && auth.uid === $uid",
            ".write": "auth != null && auth.uid === $uid",
            "admin": {
                ".validate": (f"newData.child('ts').isNumber() && newData.child('key').isString()"
                              f" && newData.child('key').val() === root.child('{c}/secret/admin').val()"),
                "key": {}, "ts": {}, **no_other,
            },
            "judge": {
                ".validate": (f"newData.child('ts').isNumber() && newData.child('key').isString() && newData.child('jid').isString()"
                              f" && newData.child('key').val() === root.child('{c}/secret/keys').child(newData.child('jid').val()).val()"),
                "jid": {}, "key": {}, "ts": {}, **no_other,
            },
            **no_other,
        }},
        "binds": {
            ".read": ADMIN, ".write": ADMIN,
            "$jid": {
                ".read": "auth != null && data.val() === auth.uid",
                # 맞는 PIN 세션이면 새 기기(새 브라우저)로 다시 연결할 수 있다. 예전 기기는 40초 안에 로그아웃된다.
                ".write": (f"auth != null && newData.val() === auth.uid"
                           f" && {SES}.child('jid').val() === $jid"
                           f" && {SES}.child('key').val() === root.child('{c}/secret/keys').child($jid).val()"),
                ".validate": "newData.isString()",
            },
        },
        # 점수 값은 제출한 심사위원(그 카드가 연결된 휴대폰)만 쓰고 고칠 수 있다.
        # 관리자도 점수를 바꿀 수는 없고 지우기(리허설 초기화, 심사위원 삭제)만 할 수 있다.
        "scores": {
            ".read": f"{ADMIN} || {HEAD}", ".write": f"{ADMIN} && !newData.exists()",
            "$jid": {
                ".read": JUDGE,
                ".write": f"{ADMIN} && !newData.exists()",
                "$cid": {
                    ".write": (f"({ADMIN} && !newData.exists()) || {JUDGE} && root.child('{c}/pub/live/locked').val() !== true"
                               f" && root.child('{c}/pub/classes').child($cid).exists()"
                               f" && root.child('{c}/pub/judges').child($jid).child('homeroom').val() !== $cid"),
                    ".validate": ("newData.hasChildren(['s', 'total', 'ts', 'uid']) && newData.child('uid').val() === auth.uid"
                                  " && newData.child('ts').isNumber() && newData.child('ts').val() <= now + 60000"
                                  " && newData.child('total').isNumber() && newData.child('total').val() >= 0 && newData.child('total').val() <= 600"),
                    # 기준별 점수: 관리자가 정한 심사항목(pub/crit)의 배점 안에서만. 아직 정하지 않았으면 config.js 기본값
                    "s": {".validate": "newData.hasChildren()",
                          "$k": {".validate": (f"newData.isNumber() && newData.val() >= 0 && newData.val() % 1 === 0 && ("
                                               f"(!root.child('{c}/pub/crit').exists() && ("
                                               + " || ".join(f"($k === '{k}' && newData.val() <= {v})" for k, v in MAX.items()) + "))"
                                               f" || (root.child('{c}/pub/crit/list').child($k).child('max').isNumber()"
                                               f" && newData.val() <= root.child('{c}/pub/crit/list').child($k).child('max').val()))")}},
                    "total": {}, "ts": {}, "uid": {}, **no_other,
                },
            },
        },
    }


rules = {"rules": {".read": False, ".write": False, **{c: contest_rules(c) for c in CONTESTS}}}
out = os.path.join(os.path.dirname(__file__), "..", "database.rules.json")
with open(out, "w", encoding="utf-8") as f:
    json.dump(rules, f, ensure_ascii=False, indent=2)
print("wrote", os.path.normpath(out))

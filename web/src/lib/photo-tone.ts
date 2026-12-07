// 사진의 조치 상태와 색 (데이터 형식 2장 photos.action_state, 결정 D-50). 사진 화면 · 올리기 화면 · 3D 보기가 같이 쓴다
//
// 일반 사진은 파랑, 조치 필요는 노랑, 조치 완료는 초록, 긴급은 빨강이다.
// 긴급도 조치 완료가 되면 초록이다. 조치 완료 사진이 이어진 조치 전 사진은 보라(조치됨 · D-52)다. 색만으로 구분하지 않도록 화면에는 글자도 같이 붙인다

/** none 일반 / needed 조치 필요 / done 조치 완료 — photos.action_state 와 같은 값 */
export const ACTION_STATES = ["none", "needed", "done"] as const;
export type ActionState = (typeof ACTION_STATES)[number];

export const ACTION_LABEL: Record<ActionState, string> = {
  none: "일반",
  needed: "조치 필요",
  done: "조치 완료",
};

/** 주소의 status 값이 상태인지. 예전 주소(open · resolved)도 받는다 (데이터 형식 12장) */
export const toActionState = (value: string | undefined): ActionState | "" => {
  if (value === "open") return "needed";
  if (value === "resolved") return "done";
  return (ACTION_STATES as readonly string[]).includes(value ?? "") ? (value as ActionState) : "";
};

/** 화면에 칠하는 색 이름. urgent 는 조치가 끝나지 않은 긴급 사진, fixed 는 조치 완료 사진이 이어진 조치 전 사진이다 */
export type Tone = "normal" | "needed" | "done" | "urgent" | "fixed";

/** 사진 한 장의 색. 긴급이어도 조치 완료면 초록. 조치 필요인데 조치 완료 사진이 이어졌으면(fixed) 보라 */
export const toneOf = (state: ActionState, urgent: boolean, fixed = false): Tone =>
  state === "done"
    ? "done"
    : state === "needed" && fixed
      ? "fixed"
      : urgent
        ? "urgent"
        : state === "needed"
          ? "needed"
          : "normal";

export const TONE_LABEL: Record<Tone, string> = {
  normal: "일반",
  needed: "조치 필요",
  done: "조치 완료",
  urgent: "긴급",
  fixed: "조치됨(전)",
};

// Tailwind 는 글자로 적힌 클래스만 만들어 준다. 이름을 조립하지 않고 통째로 적는다
export const TONE_CHIP: Record<Tone, string> = {
  normal: "bg-blue-600 text-white",
  needed: "bg-yellow-400 text-slate-900",
  done: "bg-emerald-600 text-white",
  urgent: "bg-red-600 text-white",
  fixed: "bg-violet-600 text-white",
};

export const TONE_BORDER: Record<Tone, string> = {
  normal: "border-blue-600",
  needed: "border-yellow-400",
  done: "border-emerald-600",
  urgent: "border-red-600",
  fixed: "border-violet-600",
};

export const TONE_TEXT: Record<Tone, string> = {
  normal: "text-blue-700",
  needed: "text-amber-700",
  done: "text-emerald-700",
  urgent: "text-red-600",
  fixed: "text-violet-700",
};

// 올리기 화면의 조치 상태 단추 (켜졌을 때)
export const ACTION_BUTTON_ON: Record<ActionState, string> = {
  none: "border-blue-600 bg-blue-600 text-white",
  needed: "border-yellow-400 bg-yellow-400 text-slate-900",
  done: "border-emerald-600 bg-emerald-600 text-white",
};

const RANK: Record<Tone, number> = { normal: 0, done: 1, fixed: 1, needed: 2, urgent: 3 };

/** 여러 사진이 한 칸에 모일 때(3D 보기의 방 · 묶음) 가장 급한 색. 긴급 > 조치 필요 > 조치 완료 > 일반 */
export const worstTone = (a: Tone, b: Tone): Tone => (RANK[a] >= RANK[b] ? a : b);

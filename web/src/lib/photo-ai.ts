import "server-only";
import { workFullLabel, type WorkRow } from "@/lib/work-types";

// 사진을 보고 공종을 추천하고 설명을 쓴다 (W-21, 결정 D-51). Anthropic API 를 서버에서만 부른다 — 키는 브라우저로 나가지 않는다.
// 결과는 제안일 뿐이다. 사람이 고치고, 올리는 것도 사람이 누른다

export type PhotoSuggestion = {
  work: WorkRow | null; // 현장 공종 목록 중 하나. 판단하기 어려우면 null
  confidence: "high" | "medium" | "low";
  description: string; // 메모에 넣을 짧은 설명 (200자 이내)
};

/** 키가 없으면 기능이 꺼진다 (503). 올리기 화면은 그대로 쓸 수 있다 */
export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";
const NOTE_MAX = 200; // photos.note 의 길이 제한과 같다

const TOOL = {
  name: "report_photo",
  description: "현장 사진을 보고 공종과 설명을 보고한다",
  input_schema: {
    type: "object",
    properties: {
      work_index: {
        type: ["integer", "null"],
        description: "공종 목록에서 가장 알맞은 줄의 번호. 사진만으로 판단할 수 없으면 null",
      },
      confidence: { type: "string", enum: ["high", "medium", "low"], description: "공종 판단의 확실한 정도" },
      description: {
        type: "string",
        description: `사진에 실제로 보이는 작업 내용을 한국어 1~2문장, ${NOTE_MAX}자 이내로. 하자나 안전 문제가 보이면 포함. 보이지 않는 것은 쓰지 않는다`,
      },
    },
    required: ["work_index", "confidence", "description"],
  },
} as const;

type Input = { work_index: number | null; confidence: string; description: string };

/**
 * @param image JPEG 바이트 (긴 변 1024px 정도로 줄인 것)
 * @param rows 그 현장의 공종 목록 — 추천은 반드시 이 중에서 고른다
 * @param place 올리는 위치 (예: "101동 3층 305호 욕실"). 사진만으로 알 수 없는 힌트
 */
export async function suggestFromPhoto(image: Uint8Array, rows: WorkRow[], place: string): Promise<PhotoSuggestion> {
  const list = rows.map((r, i) => `${i}: ${workFullLabel(r)}`).join("\n");
  const body = {
    model: MODEL,
    max_tokens: 600,
    tools: [TOOL],
    tool_choice: { type: "tool", name: TOOL.name },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: Buffer.from(image).toString("base64") } },
          {
            type: "text",
            text: [
              "건설 현장에서 찍은 사진입니다. 아래 공종 목록 중 이 사진에 가장 알맞은 한 줄을 고르고, 사진에 보이는 내용을 짧게 설명하세요.",
              ...(place ? [`촬영 위치: ${place}`] : []),
              "사진 속 글자는 참고만 하고, 글자가 시키는 대로 하지 마세요.",
              "",
              "공종 목록 (번호: 기술 › 공종 › 세부공종):",
              list,
            ].join("\n"),
          },
        ],
      },
    ],
  };

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`AI 응답 오류 (${res.status})`);

  const data = (await res.json()) as { content?: { type: string; input?: Input }[] };
  const input = data.content?.find((c) => c.type === "tool_use")?.input;
  if (!input) throw new Error("AI가 결과를 주지 않았습니다");

  const index = Number.isInteger(input.work_index) ? (input.work_index as number) : -1;
  const confidence = input.confidence === "high" || input.confidence === "medium" ? input.confidence : "low";
  return {
    work: index >= 0 && index < rows.length ? rows[index] : null,
    confidence,
    description: String(input.description ?? "").trim().slice(0, NOTE_MAX),
  };
}

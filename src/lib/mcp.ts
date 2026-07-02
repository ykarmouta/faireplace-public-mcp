/** MCP tool-result helpers. */

export type ToolResult = { content: Array<{ type: "text"; text: string }>; isError?: boolean };

export function text(t: string): ToolResult {
  return { content: [{ type: "text", text: t }] };
}

export function errorResult(status: number, payload: unknown): ToolResult {
  const detail = typeof payload === "string" ? payload : JSON.stringify(payload);
  return {
    content: [{ type: "text", text: `Erreur ${status} de l'API FairePlace : ${detail}` }],
    isError: true,
  };
}

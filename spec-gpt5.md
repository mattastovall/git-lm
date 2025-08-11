OpenAI Responses API — GPT-5 (Latest) Spec Sheet
Endpoint
bash
Copy
Edit
POST https://api.openai.com/v1/responses
Auth: Bearer <OPENAI_API_KEY>
Content-Type: application/json
Designed to replace most Chat Completions use cases; supports tools, structured outputs, multimodal inputs, and reasoning controls.
OpenAI Platform
+1

Request Body (top-level)
Field	Type	Required	Notes
model	string	✅	A model you have access to (e.g., a GPT-5 series ID). See “Using GPT-5” and the models reference in your account.
OpenAI Platform
input	string | array	✅	Prompt text, or a message list for multi-turn/multimodal; both are supported in Responses API.
OpenAI Platform
reasoning	object	—	For reasoning models (incl. GPT-5): {"effort": "minimal" | "low" | "medium" | "high"}.
OpenAI Platform
+1
verbosity	number | string	—	Constrains final answer verbosity (concise ↔ verbose). Exposed in API reference.
OpenAI Platform
temperature	number	—	Decoding control (as in Chat).
OpenAI Platform
top_p	number	—	Nucleus sampling.
OpenAI Platform
max_output_tokens	integer	—	Hard cap for produced tokens.
OpenAI Platform
seed	integer	—	Enable reproducibility when supported.
OpenAI Platform
response_format	object	—	Structured Outputs / JSON Schema. Example: { "type":"json_schema", "json_schema":{...}, "strict": true }.
OpenAI Platform
tools	array	—	Declarative tool list: function tools (JSON Schema) and hosted tools like web search / file search / MCP.
OpenAI Platform
+2
OpenAI Platform
+2
OpenAI Cookbook
tool_choice	string | object	—	Let model auto-decide or force a specific tool (or none).
OpenAI Platform
store	boolean	—	Opt-in to persist/inspect runs & steps for agentic flows.
OpenAI Platform
metadata	object	—	App-level metadata; echoed back. (API ref)
OpenAI Platform
stream	boolean	—	Use semantic events SSE for deltas (see Streaming).
OpenAI Platform

GPT-5-specific knobs: use reasoning.effort for depth/latency tradeoffs, and verbosity to clamp output length; both are documented in the current API.
OpenAI Platform
+1

Message / Input Shapes
Simple text:

json
Copy
Edit
{ "model": "gpt-5", "input": "Summarize this repo in 5 bullets." }
Multi-turn / multimodal style (Responses API):

The API accepts arrays that represent conversational turns and (for supported models) image/audio inputs; details and examples live under the Responses API “Create” docs.
OpenAI Platform

Tools (Function Calling & Hosted)
Function tools (JSON Schema)
json
Copy
Edit
{
  "type": "function",
  "function": {
    "name": "get_weather",
    "description": "Get weather by city",
    "parameters": {
      "type": "object",
      "properties": { "city": { "type": "string" } },
      "required": ["city"]
    }
  }
}
Declare in tools array; model emits tool calls you then execute and return results with another Responses call or via steps (depending on flow). Parallel calls are supported.
OpenAI Platform
+1

Hosted tools (agentic)
Web search (add as a tool in tools and optionally restrict domains), returns cited results.
OpenAI Platform

File search (vector store over uploaded files) for RAG.
OpenAI Cookbook

MCP (Model Context Protocol) tool connection, with allowed_tools scoping.
OpenAI Cookbook

Structured Outputs (JSON Schema)
Enforce exact JSON output:

json
Copy
Edit
{
  "response_format": {
    "type": "json_schema",
    "json_schema": {
      "name": "CommitMessage",
      "schema": {
        "type": "object",
        "properties": {
          "title": {"type":"string"},
          "body": {"type":"string"}
        },
        "required": ["title","body"]
      }
    },
    "strict": true
  }
}
Guaranteed to follow your schema when strict: true.
OpenAI Platform

Streaming (Server-Sent Events)
Set stream: true and listen for typed semantic events, e.g.:

response.created, response.output_text.delta,

response.function_call.arguments.delta,

response.completed, response.error, etc.
OpenAI Platform
+2
OpenAI Platform
+2

Response Body (non-streaming, abbreviated)
Field	Type	Notes
id	string	Response ID.
OpenAI Platform
model	string	Echoed.
OpenAI Platform
output	array	Ordered content segments (text, tool calls, etc.). Convenience fields like output_text may be present in examples.
OpenAI Platform
usage	object	Token accounting; reasoning models also report reasoning tokens.
OpenAI Platform
tool_calls	array	Any function/hosted tool calls the model initiated.
OpenAI Platform
metadata	object	Echoed back if provided.
OpenAI Platform

GPT-5 Usage Guidance (from the “Using GPT-5 / Latest model” page)
Prefer Responses API.

Use reasoning.effort to dial depth: minimal for speed, up to high for toughest tasks.

Clamp UX length with verbosity.

Pair with tools (web/file/MCP) for agentic workflows.
OpenAI Platform
+2
OpenAI Platform
+2

Minimal End-to-End Examples
1) GPT-5 with Structured Outputs + Low Effort

json
Copy
Edit
{
  "model": "gpt-5",
  "reasoning": { "effort": "low" },
  "verbosity": 0.3,
  "response_format": {
    "type": "json_schema",
    "json_schema": { "name":"Commit", "schema":{
      "type":"object",
      "properties": {
        "title":{"type":"string"},
        "body":{"type":"string"}
      },
      "required":["title","body"]
    }},
    "strict": true
  },
  "input": "Write a conventional commit (feat/fix/docs) for this diff:\n<git diff here>"
}
OpenAI Platform
+1

2) GPT-5 Function-Call then Tool Result

Request includes tools:[{type:'function',...}]; model emits a function call with arguments; you execute and feed results in a follow-up step. Parallel calls are supported.
OpenAI Platform
+1

3) GPT-5 + Web Search

Add {"type":"web_search", ...} to tools, optionally constrain domains; model can retrieve with citations.
OpenAI Platform

4) GPT-5 + File Search (RAG over PDFs)

Upload files to the vector store and enable file_search in tools; Responses API handles retrieval + synthesis.
OpenAI Cookbook

Error Handling & Limits
Standard HTTP errors; see error codes and rate limit guidance in docs/cookbook. Backoff & queue parallelism.
OpenAI Platform
OpenAI Cookbook

Related Concepts (and why they matter)
Migrating to Responses API — replaces piecemeal Chat/Assistants flows with unified agentic primitive.
OpenAI Platform

Streaming events — typed deltas simplify UI and tool piping.
OpenAI Platform

Cookbook: reasoning items, tool orchestration, MCP — concrete, runnable patterns for GPT-5 agents.
OpenAI Cookbook
+2
OpenAI Cookbook
+2

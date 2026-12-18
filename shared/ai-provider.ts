/**
 * The kinds of model provider a person can choose for their account, a project or a branch, and where the choice in
 * effect comes from. The database stores the provider by these names, and a chat session names the one its next turn
 * uses.
 */
export type AIProvider = "anthropic_api_key" | "openai_api_key" | "bedrock" | "openai_compatible";

/** Where the provider in effect is chosen: the account's own choice, or a project's or a branch's override. */
export type AIProviderSource = "account" | "project" | "branch";

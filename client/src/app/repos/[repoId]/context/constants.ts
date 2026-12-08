/** Upload size limit (UTF-8 bytes) — mirrors the server's MAX_UPLOAD_BYTES. */
export const MAX_UPLOAD_BYTES = 1_048_576;

/** `context_path_rejected` reasons; each has a `context.rejected.<reason>` message. */
export const REJECT_REASONS = ["not_md", "outside_roots", "unsafe_path", "excluded_dir", "symlink"] as const;

/** `invalid_context_roots` reasons; each has a `context.roots.reasons.<reason>` message. */
export const ROOT_REASONS = ["empty_list", "empty", "absolute", "parent_segment", "unbalanced", "invalid_char"] as const;

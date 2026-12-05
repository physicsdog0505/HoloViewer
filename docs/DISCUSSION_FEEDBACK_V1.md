# Holodocchi Discussion / Feedback V1

## Public frontend scope

Add a single official PTT-style discussion and feedback thread to Holodocchi. Users can submit plain-text messages without registering. Provide a navigation entry and a non-obstructive feedback shortcut; both open the same thread. Support desktop and mobile, chronological messages, timestamps, verified official reply presentation, older-message pagination, and bounded refresh while the thread is visible.

Keep the nickname field editable and remember the last successfully used nickname locally. Clear only the message after successful submission; preserve drafts on failure. Show that submissions are public. Handle unavailable service gracefully and keep existing site functionality unaffected.

Frontend development may use a mock API until the reviewed public API contract is available. Do not include private backend source, administration credentials or internal deployment configuration in this public repository. Production release requires separate owner approval and security review.

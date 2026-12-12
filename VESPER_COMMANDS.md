# Vesper Redo Flags & AI Commands

> **For any AI reading this file:** Follow the exact instructions for the command the user invoked without asking extra questions.

---

## Commands

### `/fontdone <font-name>`
When the user says `/fontdone <font-name>` (for example `/fontdone Instrument Serif` or `/fontdone Fraunces`):
1. Open `src/components/ChatView.tsx`.
2. Lock the New Chat minimalist hero `<h1>` (`MINIMAL_NEW_CHAT_HERO`) to the chosen `<font-name>` (`fontFamily: "'<Font Name>', Georgia, serif"` or `sans-serif` for Bricolage Grotesque).
3. Remove the temporary `HERO_FONT_OPTIONS` array, `heroFontId` state, and the font-preview pill switcher buttons below the `<h1>`.
4. Open `index.html` and remove the 7 unused preview Google Fonts from the `<link>` tag, keeping ONLY the chosen font alongside `DM Sans`, `Plus Jakarta Sans`, and `JetBrains Mono`.
5. Run `npx tsc --noEmit` to verify.

### `/modelname`
Flip `SHOW_MODEL_TAGS_IN_REASONING = true` in `src/components/ChatView.tsx` to show Gemini model tags inside the Reasoning Depth picker.

### `/redorp`
Flip `HIDE_SIDEBAR_ON_ROLEPLAY = false` in `src/App.tsx` to show the sidebar inside Roleplay Theater.

### `/removebutton`
Remove the temporary `<` and `>` circular frosted-glass welcome-preview buttons (`ChevronLeft` / `ChevronRight`), `heroPreviewIdx` state, and `getAllWelcomePreviews` usage from `src/components/ChatView.tsx` (and `getAllWelcomePreviews` from `src/utils/welcome.ts`), keeping only the live `dynamicWelcome` greeting.

---

## Redo Flags

| Flag | File | Current | Effect |
| --- | --- | --- | --- |
| `HIDE_SIDEBAR_ON_ROLEPLAY` | `src/App.tsx` | `true` | Hides the sidebar when inside Roleplay Theater (`false` = show sidebar) |
| `SHOW_SIDEBAR_NEW_CHAT_BUTTON` | `src/components/Sidebar.tsx` | `false` | Hides duplicate `New` button in Sidebar header (`true` = show button) |
| `SHOW_MODEL_TAGS_IN_REASONING` | `src/components/ChatView.tsx` | `false` | Hides Gemini model tags in Reasoning Depth picker (`true` = show tags) |
| `MINIMAL_NEW_CHAT_HERO` | `src/components/ChatView.tsx` | `true` | Claude-style minimalist New Chat welcome (`false` = restore quick-starter pills & Try Asking card) |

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

### `/removedividers`
Flip `SHOW_THOUGHT_DIVIDERS = false` in `src/components/ThinkingBlock.tsx` to remove the top & bottom hairline dividers around `ThinkingBlock`.

### `/bdaytest`
Flip `FORCE_BIRTHDAY_PREVIEW = true` (or back to `false`) in `src/utils/welcome.ts` to preview/test the Birthday Welcome + Interactive Gift Unlock anytime.

### `/nukechangebd`
Flip `SHOW_BIRTHDAY_RESET_TEST_BUTTON = false` (or remove the temporary Reset button) in `src/components/SettingsView.tsx` once birthday lock testing is done.

### `/redotheme`
Switch Dark Mode frosted glass surfaces (`.ios-glass`, `.ios-glass-card`, `.ios-glass-composer`, `.ios-glass-sidebar`) in `src/index.css` back to the **original lighter translucent dark-violet glass** (`rgba(28, 22, 46, 0.52)` / `rgba(24, 20, 39, 0.62)` / `rgba(28, 22, 46, 0.44)` / `rgba(28, 22, 46, 0.5)`). Leave Light Mode untouched.

### `/oldtheme`
Switch Dark Mode frosted glass surfaces in `src/index.css` back to the **darker obsidian frosted glass** (`rgba(14, 11, 24, 0.68)` / `rgba(13, 10, 22, 0.72)` / `rgba(14, 11, 24, 0.66)`). Leave Light Mode untouched.

---

## Redo Flags

| Flag | File | Current | Effect |
| --- | --- | --- | --- |
| `HIDE_SIDEBAR_ON_ROLEPLAY` | `src/App.tsx` | `true` | Hides the sidebar when inside Roleplay Theater (`false` = show sidebar) |
| `SHOW_SIDEBAR_NEW_CHAT_BUTTON` | `src/components/Sidebar.tsx` | `false` | Hides duplicate `New` button in Sidebar header (`true` = show button) |
| `SHOW_MODEL_TAGS_IN_REASONING` | `src/components/ChatView.tsx` | `false` | Hides Gemini model tags in Reasoning Depth picker (`true` = show tags) |
| `MINIMAL_NEW_CHAT_HERO` | `src/components/ChatView.tsx` | `true` | Claude-style minimalist New Chat welcome (`false` = restore quick-starter pills & Try Asking card) |
| `SHOW_THOUGHT_DIVIDERS` | `src/components/ThinkingBlock.tsx` | `true` | Shows hairline dividers around `ThinkingBlock` (`false` = remove dividers) |
| `SHOW_BIRTHDAY_RESET_TEST_BUTTON` | `src/components/SettingsView.tsx` | `true` | Shows temporary `Reset` button next to locked birthday for testing (`false` = remove) |
| `ENABLE_BIRTHDAY_CARD_TILT` | `src/components/BirthdayGiftBox.tsx` | `false` | Disables tilt wobble when tapping the sealed birthday card (`true` = restore tilt) |
| `SHOW_RESPONSE_META_DETAILS` | `src/components/ChatView.tsx` | `false` | Hides reasoning mode (`Balanced`, etc.) & response latency (`1.2s`) next to `Veloris` (`true` = show) |
| `DARK_GLASS_THEME` | `src/index.css` | `og-violet` | Dark Mode frosted glass preset: `obsidian` (`/oldtheme`) vs `og-violet` (`/redotheme`) |

---

## Later / TODO
- [ ] Add `branches_json` column to `vesper_messages` in Supabase (`supabase/schema.sql`, `serverDb.ts`, `src/lib/cloudStore.ts`) so prompt edit branches (`< 1 / 2 >`) sync across multiple devices, not just `localStorage`.

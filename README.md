# Social Memory for SillyTavern

### Settings across chats

The first configured chat opened after upgrading seeds the shared defaults. Saving settings with a model ID updates them for future chats. Chats without a model inherit these values, with automatic analysis disabled. Existing configurations stay independent. Use **Load shared settings** to preview the latest defaults in another chat, then save to apply. The enable switch stays local. SillyTavern stores preferences in user settings. No API keys, chat records, recap text or progress are copied.

### Optional Neon thinking control

For `gemini-4-neon` on Google AI Studio, choose **Low effort** (default), **1024 tokens** (experimental budget), or **Provider default** (no override). The proxy may reject or ignore a setting. Other model IDs are unaffected. For OpenAI-compatible custom endpoints only low reasoning effort is requested.

SillyTavern builds that only recognize Gemini 2.5/3 for thinking need a local server change. On Windows, run **Neon-Patch.bat** from the installed extension, choose **I**, and restart SillyTavern. Alternatively run `node neon-server.cjs install`. This modifies only the Google request builder in `src/endpoints/backends/chat-completions.js` for explicitly marked Neon calls. Check the server request log for `generationConfig.thinkingConfig`. Before updating SillyTavern, undo with **U** or `node neon-server.cjs undo`. Reapply if still needed after the update.

For Russian memory, use **Recap → Match names** to preview local spelling matches against Relationship Memory. Confirm only if the proposed matches are correct. This changes names in recap-derived records, including descriptions, without editing the source recap or calling a model. Check grammatical case afterward. Manually edited records are skipped. The button appears when suggestions exist and spoilers are visible. Initialization and recap review include a budget-limited list of tracker names and aliases in the model request.

Social Memory keeps track of relationships, intentions, secrets and events between characters, including NPCs who are currently offscreen. Each chat has its own file. A separate Chat Completion request can update that file without changing your main model, preset, messages or infoblock format.

**Experimental release 0.1.16** · Designed for SillyTavern 1.19.1. Works on its own or as a panel in [Roleplay Tools](https://github.com/Wanichka/sillytavern-roleplay-tools) (API v1).

## Install

In SillyTavern, open **Extensions → Install extension** and paste this URL.

```text
https://github.com/Wanichka/sillytavern-social-memory
```

Alternatively, extract the extension folder into `data/<user>/extensions/`. Make sure `manifest.json` is directly inside the extension folder. Reload SillyTavern.

## First run

1. Open a chat. Select **Social** in Roleplay Tools or click **◈ Social** if you use the standalone panel.
2. Open **Recap** to check which message was recognized. Local parsing runs without a model request.
3. Open **⚙ Settings** in the Social Memory header. Then choose the current Chat Completion proxy or a saved Chat Completion profile. Enter the exact **Model ID** from your provider. Use a model that can return JSON. Keep API keys and proxy credentials in SillyTavern.
4. Choose **Manual only**, check **Enable memory for this chat**, and click **Save settings**. To test analysis without sending any memories to the main model, set **Main prompt budget** to 0.
5. After a character replies, click **Memory → Update** and inspect the results. Adjust the frequency when you are ready for automatic updates.

### Language settings / Настройки языка

- **Interface language / Язык интерфейса** switches the Social Memory panel between English and Russian immediately for all chats in this SillyTavern account. It initially follows the SillyTavern locale, with English as the fallback.
- **Memory language / Язык записей** controls the language of new and updated descriptions in this chat, including **Review batch**. Choose **English** or **Русский**, then click **Save settings / Сохранить настройки**. English is the default and the fallback for unsupported languages from 0.1.2.

В разделе **Settings → Interface language** выбери **Русский**. Чтобы модель вела записи по-русски, в нужном чате выбери **Настройки → Язык записей → Русский → Сохранить настройки**.

Changing either language sends no model request. Existing entries, the source recap and the roleplay keep their original language.

## Initialize relationships

Open **Recap → Initialize relationships**. Confirm the maximum number of billable requests before sending the recap in batches. This reads all uninitialized entries, including those previously used as background. Each batch saves separately. Stop and resume with the same button. The model extracts explicit ties only, up to 16 per batch. Existing directional pairs are skipped by name, including archived ones. Aliases may cause duplicates. Initialization does not enable automatic updates.

## Relationship Memory Tracker

Social Memory reads names, aliases and display names from the current chat’s Relationship Memory Tracker metadata. Up to five matching characters’ scores and short dynamics may be sent to the configured analysis model within the input budget. The tracker is never modified. The extension also works without it.

Direct player relationships are excluded from new records and model context. Existing entries remain on disk. NPC intentions, secrets and consequential events may still involve the player. Use the same player name in the recap and chat.

## Modes

| Mode | What the model can do |
| --- | --- |
| Observer | Record facts supported by the story. |
| Simulator | Also develop existing ties and intentions offscreen within elapsed story time. |
| Director | NPCs may develop independent, one-sided or mixed feelings and pursue their own goals, including offscreen. Conflict is optional. |

Director can save a **Private motive** for an NPC, including a subjective reaction to the player. Tracker data stays read-only. A **Potential NPC** is an optional introduction, including canon characters adapted to the current AU or original characters. The main model can ignore it or introduce the character when appropriate. The next Director analysis can update the proposal to a character once the story confirms their appearance. Both new record types stay out of other modes and recap analysis. Review or archive unused ideas in the panel.

Director prioritizes ongoing relationships and plans. Canon and original candidates have equal standing. Original recurring proposals need a short backstory, a goal and a plausible connection. Incidental roles need a concrete event with consequences. Proposals may use up to 400 characters. Routine interactions can yield no changes for many turns.

**Intensity** controls how proactive Simulator and Director can be. Higher intensity does not require more conflict. The model may return no changes. It can propose up to five changes per request. During regular updates it reviews visible unlocked records for completed or obsolete plans, archives resolved entries and updates lasting facts. Elapsed time alone is insufficient. Archived entries can be restored.

Use **+ Add entry** to record a fact yourself. For one-sided feelings, use the **Participants** field to show direction, for example `A → B`. **Known by** lists who has that information. Pin an entry to prioritize it and protect it from model edits. Archive an entry to exclude it from future prompts. Hiding spoilers only affects the display.

## Automatic recap discovery

Social Memory reads the most recent user or system message containing a nonempty `<npcs_facts>` section and at least one of these sections.

- `<npcs_mentioned>`, `<memorable_events>`, `<visited_locations>`
- `<secrets>`, `<current_relationships>`, `<planned_events>`, `<active_quests>`

Close each tag and start list items with `-`, `*` or `•`. If an injection exists only in the outgoing prompt, use **Recap → Load file** to read the tagged text. **Use chat** resumes automatic discovery.

Normal updates send selected recap entries alongside recent turns and relevant memories. **Review batch** optionally sends one batch of unseen recap entries for fact extraction. Simulation is disabled for this operation in every mode. The pending count tracks entries the model has yet to see. Only selected facts become memory records. The full parsed list stays in **Recap**.

## Requests and privacy

Automatic requests and main prompt injection start disabled. Once enabled, the default interval is three character replies. Manual actions such as **Update** and **Review batch** can make billable requests even when automatic updates are off. Opening an existing chat does not trigger a paid backfill.

| Default budget | Purpose |
| --- | --- |
| ~4,000 input tokens | Selected chat excerpts, character thoughts, time, location, recap entries and memories. Long turns may be shortened. |
| 500 output tokens | Set **Max output (tokens)** from 150 to 10,000. Some models count reasoning toward this limit. This setting does not affect the main prompt budget. |
| ~450 main prompt tokens | Selected memories in a private `<npc_memory>` block. Set to 0 to disable this block. |

Token estimates depend on the tokenizer. The counter covers successful updates only. A provider may also charge for failed requests. The main model can read facts included in its prompt, even if a character should not know them. Review sensitive entries and use the archive when needed.

## Storage and rollback

The extension uses SillyTavern’s file API. On a local installation, memory lives on disk under `data/<user>/user/files/social-memory-*.json`. A separate `-backup.json` file holds the previous saved version. These files contain private story data and settings. The extension does not store API keys or proxy passwords in them.

Swiping, editing or deleting a processed turn rolls back affected automatic updates and later changes in the current chapter. Manual edits survive rollback. Hiding messages from context does not erase relationships. A new recap posted after the last processed turn starts a new rollback history while keeping existing records.

Use **Settings → Export JSON** before deleting history, renaming a chat or moving to a new branch. **Import JSON** replaces the target chat’s memory and disables automatic updates. Review the connection before re-enabling it.

## Tests

Run `node --test tests/social.test.mjs` with Node.js 24. Tests use fictional data and simulated model and storage requests.

Shared recap facts use one ↔ record. Independently supported attitudes can use separate → records. Memory → Review mirrors lets you archive redundant reverse rows after comparing them individually. Pinned rows are excluded. Initialization defers empty model responses until the next manual run and stops after two consecutive empty responses. No automatic retries are added.

### Update frequency

**Pending** counts all eligible replies waiting for analysis. **Auto** counts new replies since the last attempt. Each automatic request waits for the configured number of new replies, even after an empty response, cancellation or invalid output. Failures leave the oldest batch pending. **Update** processes one pending batch immediately and restarts the interval. Use it to catch up manually. When upgrading with an already full queue, the automatic counter starts at zero. No pending replies are discarded.

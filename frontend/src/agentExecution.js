import { costMessage, parseCommand, parseNumber, registeredAction } from './agent.js';
import { money, stateChanged } from './model.js';

function savedFields(project, before) {
  return { ...project, name: before.name, regions: before.regions, reference: before.reference };
}

export async function executeAgent(input, context, services) {
  let actions = parseCommand(input);
  const signal = context.signal;
  const state = { project: context.draft, selection: context.selection, catalogue: context.catalogue,
    options: context.options?.revision === context.saved.revision && context.options?.id === context.saved.id &&
      !stateChanged(context.draft, context.saved) ? context.options.items : [] };
  if (services.plan && actions.some(action => action.intent === 'unsupported') &&
      !actions.some(action => action.message?.includes('cannot delete'))) {
    try {
      const timeout = AbortSignal.timeout(29_000);
      const proposal = await services.plan(context.saved.id, { transcript: input,
        selected: state.project.regions.find(region => region.id === state.selection)?.name || null,
        recent: (context.recent || []).slice(-3) }, signal ? AbortSignal.any([signal, timeout]) : timeout);
      if (proposal.source === 'ollama' && proposal.actions.length) {
        actions = proposal.actions.filter(action => !['undo_last_action', 'remove_material', 'download_report'].includes(action.intent) ||
          /\b(?:undo|revert|remove|clear|download|export|pdf|report)\b/i.test(input)).map(action => ({ ...action,
          amount: action.value_text == null ? undefined : parseNumber(action.value_text) }));
        if (!actions.length) return { messages: ['Please state the action you want me to take.'], failures: 1 };
      } else if (proposal.source === 'ollama' && proposal.clarification) {
        return { messages: [proposal.clarification], failures: 1 };
      }
    } catch { /* Existing commands remain available when the planner is offline. */ }
  }
  let saved = context.saved;
  let history = context.history?.id === saved.id && context.history.revision === saved.revision
    && !stateChanged(state.project, saved) ? context.history.entries : [];
  let refreshEstimate = false;
  let refreshPreview = false;
  const messages = [];
  let failures = 0;
  let interrupted = false;
  let knownEstimate = Boolean(context.estimate) && !stateChanged(state.project, saved);

  function ownProject(project) {
    saved = project;
    state.project = project;
    services.adopt(project);
  }

  function updateHistory() {
    services.remember({ id: saved.id, revision: saved.revision, entries: history });
  }

  async function savePending() {
    if (!stateChanged(state.project, saved)) return;
    ownProject(await services.save(state.project));
    updateHistory();
  }

  async function preview() {
    await savePending();
    const result = await services.preview(saved.id);
    ownProject({ ...saved, preview_url: result.url });
    refreshPreview = false;
  }

  async function estimate(detail = false, budget, view) {
    await savePending();
    const result = await services.estimate(saved.id);
    services.showEstimate(result);
    knownEstimate = true;
    refreshEstimate = false;
    if (view === 'labour' && result.categories.length) {
      return result.categories.map(item => item.category + ' labour ' + money(item.labour_cost) + '.').join(' ');
    }
    if (view === 'material') {
      const largest = result.rows.filter(row => row.material_cost != null).sort((a, b) => b.material_cost - a.material_cost)[0];
      if (largest) return 'The highest priced material line is ' + largest.material + ' on ' + largest.region + ' at ' + money(largest.material_cost) + '.';
    }
    const summary = costMessage(result, detail);
    if (budget === undefined) return summary;
    if (!result.rows.some(row => row.total != null) || result.rows.some(row => row.material && row.total == null)) {
      return summary + ' Finish measuring the assigned regions before comparing the budget.';
    }
    return summary + ' Illustrative budget ' + money(budget) + (result.grand_total <= budget ? ' is met.' :
      ' is exceeded. Select a region and ask for cheaper alternatives.');
  }

  async function previewIfNeeded() {
    if (!refreshPreview || !saved.regions.some(region => region.assignment)) return;
    try {
      await preview();
      messages.push('Preview refreshed.');
    } catch (error) {
      messages.push('The design was saved, but its preview could not be refreshed. ' + error.message);
      failures++;
      refreshPreview = false;
    }
  }

  const seen = new Set();
  const deadline = Date.now() + 60_000;
  for (const [index, action] of actions.entries()) {
    if (signal?.aborted || Date.now() > deadline) {
      messages.push('Stopped before starting the next action. Confirmed edits remain saved.');
      interrupted = true;
      break;
    }
    const fingerprint = JSON.stringify([action, saved.revision, state.selection]);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    const label = action.intent.replaceAll('_', ' ');
    context.progress?.(index, label, 'Working');
    let plan;
    try {
      plan = registeredAction(state, action);
    } catch (error) {
      messages.push(error.message);
      context.progress?.(index, label, 'Needs attention');
      if (!state.project.regions.length && ['select_region', 'apply_material', 'change_color', 'set_measurement', 'recommend_materials'].includes(action.intent)) {
        services.showStep(state.project.image ? 1 : 0);
        messages.push(state.project.image ? 'Trace the region before applying a finish or measurement.' : 'Upload a photograph to begin.');
      }
      failures++;
      if (action.region || action.intent === 'select_region') state.selection = null;
      continue;
    }
    try {
      if (plan.patch && (stateChanged(plan.patch, saved) || stateChanged(plan.patch, state.project))) {
        const before = state.project;
        const changedByAssistant = stateChanged(plan.patch, before);
        ownProject(await services.save(plan.patch));
        if (changedByAssistant) history = [...history.slice(-19), { before, selection: plan.selection ?? state.selection }];
        updateHistory();
        services.showEstimate(null);
        refreshEstimate = true;
        refreshPreview ||= Boolean(plan.visual);
      }
      switch (plan.operation) {
        case 'preview':
          await preview();
          messages.push('Renovation preview generated.');
          break;
        case 'estimate':
          await previewIfNeeded();
          messages.push(await estimate(plan.detail, plan.budget, plan.view));
          break;
        case 'options': {
          await savePending();
          const result = await services.alternatives(saved.id, plan.region.id);
          state.options = result.options;
          services.showOptions({ id: saved.id, revision: saved.revision, items: result.options });
          messages.push(result.options.length ? result.options.map((item, index) =>
            (index + 1) + '. ' + item.name + ' — ' + money(item.total) + ' for ' + plan.region.name + '.').join(' ') :
            'No lower-priced measured alternative is available. Confirm the net measurement if it is missing.');
          break;
        }
        case 'save':
          if (plan.name && context.names.some(name => name.toLowerCase() === plan.name.toLowerCase())) {
            messages.push('A project already uses that name. Choose a different name for the variant.');
            failures++;
            context.progress?.(index, label, 'Needs attention');
            continue;
          }
          await savePending();
          if (plan.name) {
            const variant = await services.duplicate(saved.id, plan.name);
            context.names.push(variant.name);
            services.showVariant(variant);
            messages.push('Saved “' + variant.name + '” as a design variant. The current design is still open.');
          } else {
            const current = await services.get(saved.id);
            if (current.revision !== saved.revision) throw new Error('This design changed in another window. Reopen it before saving.');
            messages.push('The current design is saved.');
          }
          break;
        case 'undo': {
          const latest = history.at(-1);
          if (!latest || stateChanged(state.project, saved)) {
            messages.push('There’s no assistant change to undo for this saved design. Manual region edits have their own Undo button.');
            failures++;
            context.progress?.(index, label, 'Needs attention');
            continue;
          }
          ownProject(await services.save(savedFields(saved, latest.before)));
          history = history.slice(0, -1);
          updateHistory();
          services.showEstimate(null);
          refreshEstimate = true;
          refreshPreview ||= !saved.preview_url;
          if (latest.selection) plan.selection = latest.selection;
          messages.push('Undid the last assistant change.');
          break;
        }
        case 'report':
          await savePending();
          if (refreshEstimate || !knownEstimate) messages.push(await estimate());
          await services.report(saved.id);
          messages.push('PDF report downloaded.');
          refreshPreview = false;
          if (!saved.preview_url) {
            try {
              const current = await services.get(saved.id);
              if (current.revision === saved.revision) ownProject(current);
            } catch {
              messages.push('The report downloaded, but the workspace preview could not be refreshed.');
            }
          }
          break;
        default:
          break;
      }
      if (plan.selection !== undefined) {
        state.selection = plan.selection;
        services.select(plan.selection);
      }
      if (plan.step !== undefined) services.showStep(plan.step);
      if (plan.message) messages.push(plan.message);
      context.progress?.(index, label, 'Done');
    } catch (error) {
      messages.push(error.message || 'The server could not finish that action.');
      failures++;
      context.progress?.(index, label, 'Failed');
      interrupted = true;
      break;
    }
  }
  if (signal?.aborted && !interrupted) messages.push('Stopped. Confirmed edits remain saved.');
  if (!interrupted && !signal?.aborted) {
    await previewIfNeeded();
    if (refreshEstimate) {
      try {
        messages.push(await estimate());
      } catch (error) {
        failures++;
        messages.push('The design was saved, but the estimate could not be refreshed. ' + error.message);
      }
    }
  }
  return { messages, failures };
}

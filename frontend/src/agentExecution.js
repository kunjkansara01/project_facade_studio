import { costMessage, parseCommand, registeredAction } from './agent.js';
import { stateChanged } from './model.js';

function savedFields(project, before) {
  return { ...project, name: before.name, regions: before.regions, reference: before.reference };
}

export async function executeAgent(input, context, services) {
  const actions = parseCommand(input);
  const state = { project: context.draft, selection: context.selection, catalogue: context.catalogue };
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

  async function estimate(detail = false) {
    await savePending();
    const result = await services.estimate(saved.id);
    services.showEstimate(result);
    knownEstimate = true;
    refreshEstimate = false;
    return costMessage(result, detail);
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

  for (const action of actions) {
    let plan;
    try {
      plan = registeredAction(state, action);
    } catch (error) {
      messages.push(error.message);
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
          messages.push(await estimate(plan.detail));
          break;
        case 'save':
          if (plan.name && context.names.some(name => name.toLowerCase() === plan.name.toLowerCase())) {
            messages.push('A project already uses that name. Choose a different name for the variant.');
            failures++;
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
    } catch (error) {
      messages.push(error.message || 'The server could not finish that action.');
      failures++;
      interrupted = true;
      break;
    }
  }
  if (!interrupted) {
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

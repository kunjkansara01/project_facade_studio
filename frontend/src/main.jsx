import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, download } from './api';
import { executeAgent } from './agentExecution';
import { RegionEditor } from './editor';
import { isOpening, stateChanged } from './model';
import { Dashboard, EstimateScreen, MaterialsScreen, PreviewScreen, ReportScreen, UploadScreen } from './screens';
import { Brand, Button, Dialog, Icon } from './ui';
import { VoiceAssistant } from './VoiceAssistant';
import './styles.css';

const steps = [
  ['Photo', 'photo', 'Upload a house photo', 'Start with a clear exterior view.'],
  ['Regions', 'draw', 'Trace the facade', 'Outline each surface you want to change. Mark windows and doors as openings.'],
  ['Materials', 'layers', 'Select exterior finishes', 'Assign a compatible finish to each surface.'],
  ['Preview', 'compare', 'Compare your design', 'Review how the finishes look on your photograph.'],
  ['Estimate', 'ruler', 'Measure and estimate', 'Set a photo reference or enter net measurements. Adjust the rates for your project.'],
  ['Report', 'file', 'Review your renovation report', 'Check your design and estimate before downloading the PDF.'],
];

async function sampleFile(sample) {
  const response = await fetch(`/samples/${sample.filename}`);
  if (!response.ok) throw new Error('The sample photo is temporarily unavailable.');
  return new File([await response.blob()], sample.filename, { type: 'image/jpeg' });
}

function App() {
  const [projects, setProjects] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [catalogue, setCatalogue] = useState([]);
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState(null);
  const [estimate, setEstimate] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [voiceOpen, setVoiceOpen] = useState(false);
  const voiceUndo = useRef(null);
  const voiceOptions = useRef(null);
  const lock = useRef(false);
  const main = useRef(null);
  const dirty = Boolean(draft && saved && stateChanged(draft, saved));
  const preview = dirty ? null : saved?.preview_url;

  useEffect(() => {
    let active = true;
    Promise.allSettled([api.projects(), api.materials()]).then(([listing, materials]) => {
      if (!active) return;
      if (listing.status === 'fulfilled') setProjects(listing.value);
      if (materials.status === 'fulfilled') setCatalogue(materials.value);
      if (listing.status === 'rejected' || materials.status === 'rejected') {
        setError('The local server could not be reached. Start the backend and refresh this page.');
      }
      setLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!dirty) return undefined;
    const protect = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [dirty]);

  function run(label, work) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setError('');
    setNotice('');
    return Promise.resolve().then(work).catch(reason => {
      setError(reason.message || 'Something went wrong.');
    }).finally(() => {
      lock.current = false;
      setBusy('');
    });
  }

  function adopt(project, destination) {
    setSaved(project);
    setDraft(project);
    if (destination !== undefined) {
      if (project.id !== draft?.id) {
        setVoiceOpen(false);
        voiceUndo.current = null;
      }
      setStep(destination);
      setSelected(null);
      setEstimate(null);
      window.scrollTo(0, 0);
    }
    rememberProject(project);
  }

  function rememberProject(project) {
    const summary = { id: project.id, name: project.name, variant_of: project.variant_of,
      has_image: Boolean(project.image), updated_at: project.updated_at };
    setProjects(previous => [summary, ...previous.filter(row => row.id !== summary.id)]
      .sort((left, right) => right.updated_at.localeCompare(left.updated_at)));
  }

  async function save() {
    if (!dirty) return saved;
    const project = await api.save(draft);
    adopt(project);
    return project;
  }

  function open(id, destination) {
    run('Opening project…', async () => {
      if (dirty) await save();
      const project = await api.get(id);
      adopt(project, destination ?? (project.image ? 1 : 0));
    });
  }

  function dashboard() {
    if (!draft) return;
    run('Returning to projects…', async () => {
      await save();
      setDraft(null);
      setSaved(null);
      setEstimate(null);
      setVoiceOpen(false);
      voiceUndo.current = null;
      window.scrollTo(0, 0);
    });
  }

  function go(destination) {
    if (destination === step || (destination && !draft.image)) return;
    run(destination > 3 ? 'Calculating estimate…' : 'Saving project…', async () => {
      const project = await save();
      if (destination > 3) setEstimate(await api.estimate(project.id));
      if (destination === 2 && !project.regions.some(region => region.id === selected && !isOpening(region.category))) {
        setSelected(project.regions.find(region => !isOpening(region.category))?.id ?? null);
      }
      setStep(destination);
      window.scrollTo(0, 0);
      requestAnimationFrame(() => main.current?.focus());
    });
  }

  async function startSample(sample) {
    const file = await sampleFile(sample);
    const newProject = await api.create(sample.name);
    adopt(newProject, 0);
    const project = await api.upload(newProject, file);
    adopt(project, 0);
    setNotice('Sample photograph validated.');
  }

  function upload(file) {
    if (draft.image) {
      setDialog({ kind: 'replace', file });
      return;
    }
    sendPhoto(file);
  }

  function sendPhoto(file) {
    run('Checking photograph…', async () => {
      const project = await api.upload(saved, file);
      adopt(project, 0);
      setNotice('Photograph validated.');
    });
  }

  function update(patch) {
    voiceUndo.current = null;
    setDraft(current => ({ ...current, ...patch }));
    setEstimate(null);
    setNotice('');
  }

  const updateRegion = (id, patch) => update({
    regions: draft.regions.map(region => region.id === id ? { ...region, ...patch } : region),
  });

  function namedAction(event) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('name').trim();
    const kind = dialog.kind;
    if (!value) {
      setError('Enter a project name.');
      return;
    }
    setDialog(null);
    run(kind === 'new' ? 'Creating project…' : 'Saving project…', async () => {
      if (kind === 'new') return adopt(await api.create(value), 0);
      if (kind === 'variant') {
        const project = await save();
        adopt(await api.duplicate(project.id, value), 3);
        setNotice('Design variant saved.');
        return;
      }
      if (draft.name === value && !dirty) return;
      adopt(await api.save({ ...draft, name: value }));
      setNotice('Project renamed.');
    });
  }

  const generate = () => run('Applying finishes…', async () => {
    const project = await save();
    const result = await api.preview(project.id);
    adopt({ ...project, preview_url: result.url });
    setNotice('Conceptual preview ready.');
  });

  const calculate = () => run('Calculating estimate…', async () => {
    const project = await save();
    setEstimate(await api.estimate(project.id));
    setNotice('Estimate updated and saved.');
  });

  const report = () => run('Preparing PDF…', async () => {
    const project = await save();
    const file = await api.report(project.id);
    download(file, 'facade-studio-estimate.pdf');
    if (!project.preview_url) adopt(await api.get(project.id));
    setNotice('Report downloaded.');
  });

  function command(transcript, { signal, recent, progress } = {}) {
    return run('Running assistant command…', async () => {
      try {
        const clean = transcript.trim().replace(/^(?:(?:now|please|then)[, ]+|(?:can|could) you (?:please )?)+/i, '').replace(/[.!?]+$/, '');
        const named = clean.match(/^(create|open|rename) (?:a |the |this )?(?:new )?project(?: (?:called|named|to))? (.+)$/i);
        if (/^(?:go (?:back )?to|open|show) (?:the )?(?:project )?dashboard$/i.test(clean)) {
          if (draft) await save();
          setDraft(null);
          setSaved(null);
          setEstimate(null);
          voiceUndo.current = null;
          voiceOptions.current = null;
          return { messages: ['Opened the project dashboard.'] };
        }
        if (/^(?:list|show)(?: me)? (?:my |the )?projects$/i.test(clean)) {
          const rows = await api.projects();
          setProjects(rows);
          return { messages: [rows.length ? 'Your projects include ' + rows.slice(0, 12).map(row => row.name).join(', ') + '.' : 'Create a project to get started.'] };
        }
        if (named) {
          const [, verb, rawName] = named;
          const name = rawName.trim();
          if (!name || name.length > 80) throw new Error('Use a project name between 1 and 80 characters.');
          if (verb.toLowerCase() === 'rename') {
            if (!draft) throw new Error('Open the project you want to rename first.');
            adopt(await api.save({ ...draft, name }));
            return { messages: ['Renamed the project to ' + name + '.'] };
          }
          if (draft) await save();
          if (verb.toLowerCase() === 'create') {
            adopt(await api.create(name), 0);
            return { messages: ['Created ' + name + '. Upload an exterior photograph to continue.'] };
          }
          const matches = (await api.projects()).filter(row => row.name.toLowerCase() === name.toLowerCase());
          if (matches.length !== 1) throw new Error(matches.length ? 'Several projects use that name. Choose one from the project dashboard.' : 'No project has that name. Say “List projects”.');
          const project = await api.get(matches[0].id);
          adopt(project, project.image ? 1 : 0);
          return { messages: ['Opened ' + project.name + '.'] };
        }
        if (!draft) return { messages: ['Say “Create project named My exterior” or “List projects”. Then upload an exterior photograph.'] };
        return await executeAgent(transcript, {
          draft, saved, selection: selected, catalogue, estimate, history: voiceUndo.current,
          options: voiceOptions.current, signal, recent, progress,
          names: projects.map(project => project.name),
        }, {
          save: api.save,
          plan: api.plan,
          alternatives: api.alternatives,
          showOptions: options => { voiceOptions.current = options; },
          preview: api.preview,
          estimate: api.estimate,
          duplicate: api.duplicate,
          get: api.get,
          adopt,
          remember: history => { voiceUndo.current = history; },
          showVariant: rememberProject,
          showEstimate: setEstimate,
          showStep: setStep,
          select: setSelected,
          report: async id => download(await api.report(id), 'facade-studio-estimate.pdf'),
        });
      } catch (reason) {
        return { messages: [reason.message || 'The command could not be completed.'], failures: 1 };
      }
    });
  }

  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <Brand onClick={dashboard} />
        <div className="topbar-actions">
          <Button icon="grid" variant="quiet" onClick={dashboard} disabled={Boolean(busy)}>Projects</Button>
          <Button icon="mic" className="voice-open" aria-label="Open Facade Voice Assistant" aria-expanded={voiceOpen}
            onClick={() => setVoiceOpen(true)} disabled={Boolean(busy)}>Assistant</Button>
          {draft ? <Button icon="check" variant="primary" disabled={Boolean(busy) || !dirty}
            onClick={() => run('Saving project…', async () => { await save(); setNotice('Project saved.'); })}>Save project</Button> :
            <Button icon="plus" variant="primary" disabled={Boolean(busy)} onClick={() => setDialog({ kind: 'new' })}>New project</Button>}
        </div>
      </div>
    </header>
    <main ref={main} tabIndex={-1} className={draft ? 'main workspace' : 'main home'} aria-busy={Boolean(busy)}>
      {(error || busy || notice) && <div className={`status ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}>
        {busy && !error && <span className="spinner" />}{error || busy || notice}
        {!busy && <button type="button" className="icon-button" aria-label="Dismiss message" onClick={() => { setError(''); setNotice(''); }}>
          <Icon name="close" size={16} /></button>}
      </div>}
      <div inert={busy ? true : undefined}>
        {draft ? <>
          <div className="workspace-top">
            <button type="button" className="link-button" onClick={dashboard}><Icon name="back" size={16} /> All projects</button>
            <div className="project-title"><h1>{draft.name}</h1><Button icon="draw" variant="quiet"
              onClick={() => setDialog({ kind: 'rename' })}>Rename</Button></div>
            <p className="save-state"><span className={dirty ? 'save-dot dirty' : 'save-dot'} />{dirty ? 'Unsaved edits' : 'Saved locally'}</p>
          </div>
          <nav className="workflow" aria-label="Renovation workflow">{steps.map(([name, icon], index) =>
            <button key={name} type="button" aria-current={step === index ? 'step' : undefined} disabled={Boolean(index && !draft.image)}
              className={step === index ? 'workflow-step current' : 'workflow-step'} onClick={() => go(index)}>
              <Icon name={icon} size={19} /><span>{name}</span>
            </button>)}
          </nav>
          <div className="screen-heading"><h2>{steps[step][2]}</h2><p>{steps[step][3]}</p></div>
          {step === 0 && <UploadScreen draft={draft} busy={busy} onFile={upload}
            onSample={sample => run('Checking sample photograph…', async () => {
              const file = await sampleFile(sample);
              adopt(await api.upload(saved, file), 0);
              setNotice('Sample photograph validated.');
            })} />}
          {step === 1 && <RegionEditor key={draft.id} draft={draft} selected={selected} setSelected={setSelected}
            onRegions={regions => update({ regions })} />}
          {step === 2 && <MaterialsScreen draft={draft} selected={selected} setSelected={setSelected}
            catalogue={catalogue} updateRegion={updateRegion} />}
          {step === 3 && <PreviewScreen draft={draft} preview={preview} catalogue={catalogue} projects={projects}
            generate={generate} duplicate={() => setDialog({ kind: 'variant' })} goMaterials={() => go(2)} onOpen={id => open(id, 3)} />}
          {step === 4 && <EstimateScreen draft={draft} estimate={estimate} updateRegion={updateRegion} catalogue={catalogue} selected={selected}
            onReference={reference => update({ reference })} calculate={calculate} />}
          {step === 5 && <ReportScreen draft={draft} preview={preview} estimate={estimate} onDownload={report} toPreview={() => go(3)} />}
          <div className="workflow-footer">
            <Button icon="back" onClick={() => go(step - 1)} disabled={step === 0}>Back</Button>
            {step < 5 && <Button variant="primary" onClick={() => go(step + 1)}
              disabled={!draft.image}>{`Continue to ${steps[step + 1][0].toLowerCase()}`}<Icon name="arrow" size={16} /></Button>}
          </div>
        </> : <Dashboard projects={projects} loaded={loaded} onCreate={() => setDialog({ kind: 'new' })}
          onOpen={open} onSample={sample => run('Opening sample home…', () => startSample(sample))} />}
      </div>
    </main>
    <VoiceAssistant key={draft?.id ?? 'dashboard'} project={draft ?? { name: 'Projects' }} selected={draft?.regions.find(region => region.id === selected)}
      busy={busy} open={voiceOpen} onClose={() => {
        setVoiceOpen(false);
        requestAnimationFrame(() => document.querySelector('.voice-open')?.focus());
      }} onClear={() => { voiceOptions.current = null; }} onCommand={command} />
    <footer className="site-footer"><span>Facade Studio</span><a href="/docs" target="_blank" rel="noreferrer">API documentation <span aria-hidden="true">↗</span></a></footer>
    {dialog && (dialog.kind === 'replace' ? <Dialog title="Replace the photograph?" onClose={() => setDialog(null)}>
      <p>Replacing this photo clears the region outlines, material assignments and calibration for this design.</p>
      <div className="dialog-actions"><Button onClick={() => setDialog(null)}>Cancel</Button>
        <Button variant="primary" onClick={() => { const file = dialog.file; setDialog(null); sendPhoto(file); }}>Replace photograph</Button></div>
    </Dialog> : <Dialog title={{ new: 'New project', rename: 'Rename project', variant: 'Save design variant' }[dialog.kind]}
      onClose={() => setDialog(null)}>
      <form className="stack" onSubmit={namedAction}>
        <label>Project name<input name="name" autoFocus required maxLength={80} placeholder="e.g. Front elevation"
          defaultValue={dialog.kind === 'rename' ? draft.name : dialog.kind === 'variant' ? `${draft.name.slice(0, 69)} — variant` : ''} /></label>
        <div className="dialog-actions"><Button onClick={() => setDialog(null)}>Cancel</Button>
          <Button type="submit" variant="primary">{dialog.kind === 'new' ? 'Create project' : 'Save'}</Button></div>
      </form>
    </Dialog>)}
  </>;
}

createRoot(document.getElementById('root')).render(<App />);

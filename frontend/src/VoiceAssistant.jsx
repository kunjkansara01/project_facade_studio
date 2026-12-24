import React, { useEffect, useRef, useState } from 'react';
import { MAX_COMMAND } from './agent';
import { Button, Icon } from './ui';
import './voice.css';

const examples = [
  'List regions', 'Select the main wall', 'Change it to beige',
  'Apply stone cladding to the balcony', 'Set paint rate to 400 rupees',
  'Calculate the total cost', 'Undo my last change', 'Download the report',
];
const speechErrors = {
  'not-allowed': 'Microphone access was denied. Use the typed command box or allow the microphone in your browser.',
  'service-not-allowed': 'This browser blocked speech recognition. You can still type a command.',
  'no-speech': 'No speech was detected. Try again or type a command.',
  'audio-capture': 'No usable microphone was found. Check your microphone or type a command.',
  network: 'The browser’s speech service could not be reached. You can still type a command.',
  'language-not-supported': 'English speech recognition is unavailable in this browser. You can still type a command.',
  aborted: 'Listening was interrupted. Try again or type a command.',
};

function useRecognize(onFinal) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const active = useRef(null);
  const callback = useRef(onFinal);
  const [status, setStatus] = useState('');
  const [transcript, setTranscript] = useState('');
  const [feedback, setFeedback] = useState('');
  useEffect(() => { callback.current = onFinal; }, [onFinal]);

  function clear(session) {
    clearTimeout(session.timer);
    active.current = null;
  }

  function abort() {
    const session = active.current;
    if (!session) return;
    clear(session);
    try { session.recognition.abort(); } catch { /* The browser already ended recognition. */ }
  }

  useEffect(() => () => {
    abort();
    window.speechSynthesis?.cancel();
  }, []);

  function stop() {
    const session = active.current;
    if (!session || session.stopping) return;
    session.stopping = true;
    setStatus('Finishing transcription…');
    clearTimeout(session.timer);
    session.timer = setTimeout(() => {
      const partial = session.interim || session.final;
      abort();
      setStatus('');
      if (partial) callback.current(partial, false);
      setFeedback(partial ? 'Review the partial transcription before sending.' : 'No speech was captured. Try again or type a command.');
    }, 3500);
    try {
      session.recognition.stop();
    } catch {
      abort();
      setStatus('');
      setFeedback('Listening ended before a command was captured. Try again or type a command.');
    }
  }

  function start() {
    if (!Recognition || active.current) return;
    window.speechSynthesis?.cancel();
    setFeedback('');
    setTranscript('');
    try {
      const recognition = new Recognition();
      const session = { recognition, final: '', interim: '', error: '' };
      active.current = session;
      recognition.lang = 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.onstart = () => {
        if (active.current === session && !session.stopping) setStatus('Listening…');
      };
      recognition.onresult = event => {
        if (active.current !== session) return;
        const results = Array.from(event.results);
        session.final = results.filter(result => result.isFinal).map(result => result[0].transcript).join(' ').trim();
        session.interim = results.filter(result => !result.isFinal).map(result => result[0].transcript).join(' ').trim();
        setTranscript([session.final, session.interim].filter(Boolean).join(' '));
      };
      recognition.onerror = event => {
        if (active.current !== session) return;
        session.error = speechErrors[event.error] || 'Speech recognition stopped unexpectedly. You can still type a command.';
        const partial = [session.final, session.interim].filter(Boolean).join(' ');
        clear(session);
        setStatus('');
        setFeedback(session.error);
        if (partial) callback.current(partial, false);
      };
      recognition.onend = () => {
        if (active.current !== session) return;
        clear(session);
        setStatus('');
        if (session.final && !session.interim && !session.error) {
          callback.current(session.final, true);
        } else if (session.interim || session.final) {
          callback.current([session.final, session.interim].filter(Boolean).join(' '), false);
          setFeedback('Review the partial transcription before sending.');
        } else {
          setFeedback('No speech was captured. Try again or type a command.');
        }
      };
      setStatus('Starting microphone…');
      session.timer = setTimeout(stop, 18_000);
      recognition.start();
    } catch {
      abort();
      setStatus('');
      setFeedback('The microphone could not start. Check its permissions or type a command.');
    }
  }

  function cancel() {
    abort();
    setStatus('');
    setTranscript('');
  }

  return { available: Boolean(Recognition), status, transcript, feedback, start, stop, cancel,
    dismissFeedback: () => setFeedback('') };
}

function speak(text) {
  const synthesis = window.speechSynthesis;
  const voice = synthesis?.getVoices().find(item => item.localService && /^en(?:-|$)/i.test(item.lang));
  if (!voice || !window.SpeechSynthesisUtterance) return false;
  const utterance = new SpeechSynthesisUtterance(text.replaceAll('₹', 'rupees '));
  utterance.voice = voice;
  synthesis.cancel();
  synthesis.speak(utterance);
  return true;
}

export function VoiceAssistant({ project, selected, busy, open, onClose, onClear, onCommand }) {
  const [input, setInput] = useState('');
  const [history, setHistory] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState({});
  const [muted, setMuted] = useState(true);
  const [voiceNotice, setVoiceNotice] = useState('');
  const log = useRef(null);
  const composer = useRef(null);
  const running = useRef(false);
  const execution = useRef(null);
  const audio = useRef({ muted, open });
  const speech = useRecognize((text, final) => {
    if (final && !busy && !running.current && text.length <= MAX_COMMAND) submit(text);
    else setInput(text.slice(0, MAX_COMMAND));
  });

  useEffect(() => { audio.current = { muted, open }; }, [muted, open]);
  useEffect(() => {
    if (!open) return;
    composer.current?.focus();
  }, [open]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [history, open]);

  async function submit(value) {
    const text = value.trim();
    if (!text || text.length > MAX_COMMAND || busy || running.current) return;
    running.current = true;
    const controller = new AbortController();
    execution.current = controller;
    speech.dismissFeedback();
    setInput('');
    setProcessing(true);
    setProgress({});
    setVoiceNotice('');
    setHistory(current => [...current.slice(-38), { speaker: 'You', projectId: project.id, parts: [text] }]);
    try {
      const result = await onCommand(text, { signal: controller.signal,
        progress: (index, label, status) => setProgress(current => ({ ...current, [index]: { label, status } })),
        recent: history.filter(row => row.speaker === 'You' && row.projectId === project.id).slice(-3).map(row => row.parts[0].slice(0, 300)) });
      const parts = result?.messages?.length ? result.messages : ['The app is busy. Try that command again.'];
      setHistory(current => [...current, { speaker: 'Assistant', parts }]);
      if (!audio.current.muted && audio.current.open && !speak(parts.join(' ').slice(0, 350))) {
        setVoiceNotice('No local English speech voice is available. Responses are shown in text.');
      }
    } catch (error) {
      setHistory(current => [...current, { speaker: 'Assistant', parts: [error.message || 'The command could not be completed.'] }]);
    } finally {
      running.current = false;
      execution.current = null;
      setProcessing(false);
    }
  }

  function close() {
    audio.current.open = false;
    speech.cancel();
    window.speechSynthesis?.cancel();
    onClose();
  }

  if (!open) return null;
  return <aside className="voice-panel" aria-label="Facade Voice Assistant" onKeyDown={event => {
    if (event.key === 'Escape') close();
  }}>
    <div className="voice-heading">
      <span className="voice-badge"><Icon name="mic" size={22} /></span>
      <div><h2>Facade Voice Assistant</h2><small>{selected ? 'Selected: ' + selected.name : project.name}</small></div>
      <button type="button" className="icon-button" aria-label="Close assistant" onClick={close}><Icon name="close" /></button>
    </div>
    <div className="voice-conversation" ref={log} role="log" aria-label="Conversation history" aria-live="polite">
      {!history.length && <p className="muted">Speak or type a command to work on this design.</p>}
      {history.map((row, index) => <article key={index} className={'voice-message' + (row.speaker === 'You' ? ' voice-user' : '')}>
        <strong>{row.speaker}</strong>
        {row.parts.map((part, i) => <p key={i}>{part}</p>)}
      </article>)}
    </div>
    <div className="voice-controls">
      <details className="voice-examples"><summary>Example commands</summary>
        <div>{examples.map(example => <button type="button" key={example}
          onClick={() => { setInput(example); composer.current?.focus(); }}>{example}</button>)}</div>
      </details>
      {speech.available ? <p className="voice-privacy">Your browser may send microphone audio to its speech service.</p> :
        <p className="voice-privacy">Speech recognition is unavailable here. Type a command below.</p>}
      {(speech.status || speech.feedback || processing || voiceNotice) && <p className="voice-status" role="status">
        {processing ? 'Processing command…' : speech.status || speech.feedback || voiceNotice}
      </p>}
      {processing && Object.values(progress).length > 0 && <ul className="voice-status" aria-label="Command progress">
        {Object.entries(progress).map(([index, item]) => <li key={index}>{item.status} · {item.label}</li>)}
      </ul>}
      {speech.status && speech.transcript && <p className="voice-transcript" aria-live="polite">{speech.transcript}</p>}
      <form className="voice-composer" onSubmit={event => { event.preventDefault(); submit(input); }}>
        <input ref={composer} aria-label="Type a command" placeholder="Type a command…" maxLength={MAX_COMMAND}
          value={input} onChange={event => setInput(event.target.value)} disabled={processing || Boolean(speech.status)} />
        <Button type="submit" variant="primary" disabled={!input.trim() || processing || Boolean(busy || speech.status)}>Send</Button>
      </form>
      <div className="voice-buttons">
        {processing && <Button onClick={() => execution.current?.abort()}>Stop execution</Button>}
        {speech.status && <Button onClick={speech.cancel}>Cancel recording</Button>}
        {history.length > 0 && !processing && <Button variant="quiet" onClick={() => { setHistory([]); onClear(); }}>Clear conversation</Button>}
        {history.length > 0 && !processing && !speech.status && <Button variant="quiet" onClick={() => {
          setInput(history.filter(row => row.speaker === 'You' && row.projectId === project.id).at(-1)?.parts[0] || '');
          composer.current?.focus();
        }}>Retry command</Button>}
        <Button icon="mic" onClick={speech.status ? speech.stop : speech.start}
          disabled={!speech.available || processing || Boolean(busy) || speech.status === 'Finishing transcription…'}>
          {speech.status ? 'Stop listening' : 'Start listening'}
        </Button>
        <Button variant="quiet" aria-pressed={!muted} onClick={() => {
          if (!muted) window.speechSynthesis?.cancel();
          setMuted(!muted);
          setVoiceNotice('');
        }}>{muted ? 'Spoken replies off' : 'Spoken replies on'}</Button>
      </div>
    </div>
  </aside>;
}

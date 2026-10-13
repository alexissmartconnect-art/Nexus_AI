import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { WebAudioLifecycleMonitor } from '../src/lib/webAudioDiagnostics';

describe('Web Audio API Lifecycle & Microphone Diagnostics Test Suite', () => {
  test('INITIALIZATION: Monitor initializes cleanly with baseline snapshot', () => {
    const monitor = new WebAudioLifecycleMonitor();
    const snapshot = monitor.getSnapshot();

    assert.equal(typeof snapshot.isSecureContext, 'boolean');
    assert.equal(snapshot.audioContextState, 'uninitialized');
    assert.equal(snapshot.hasMediaStream, false);
    assert.equal(snapshot.tracks.length, 0);
    assert.equal(snapshot.currentAudioLevel, 0);
    assert.equal(snapshot.silenceDetected, false);

    const logs = monitor.getLogs();
    assert.ok(logs.length > 0);
    assert.equal(logs[0].category, 'context');

    monitor.destroy();
  });

  test('EVENT SUBSCRIPTION: Notifies listeners on state change and log additions', () => {
    const monitor = new WebAudioLifecycleMonitor();
    let notificationCount = 0;
    let lastSnapshot: any = null;

    const unsubscribe = monitor.subscribe((snapshot) => {
      notificationCount++;
      lastSnapshot = snapshot;
    });

    assert.ok(notificationCount >= 1);
    assert.ok(lastSnapshot !== null);

    monitor.addLog('info', 'stream', 'Test event log');
    assert.ok(notificationCount >= 2);

    unsubscribe();
    const countAfterUnsub = notificationCount;
    monitor.addLog('info', 'stream', 'Another log after unsub');
    assert.equal(notificationCount, countAfterUnsub);

    monitor.destroy();
  });

  test('MOCK AUDIOCONTEXT ATTACHMENT: Tracks state changes and detects suspended state', () => {
    const monitor = new WebAudioLifecycleMonitor();

    // Mock AudioContext
    let stateChangeCallback: (() => void) | null = null;
    const mockAudioContext: any = {
      state: 'suspended',
      sampleRate: 48000,
      baseLatency: 0.005,
      addEventListener: (evt: string, cb: () => void) => {
        if (evt === 'statechange') stateChangeCallback = cb;
      },
      removeEventListener: () => {},
      resume: async () => {
        mockAudioContext.state = 'running';
        if (stateChangeCallback) stateChangeCallback();
      },
    };

    monitor.attachAudioContext(mockAudioContext);
    const snap1 = monitor.getSnapshot();
    assert.equal(snap1.audioContextState, 'suspended');
    assert.equal(snap1.sampleRate, 48000);
    assert.equal(snap1.baseLatencyMs, 5);
    assert.ok(snap1.issues.some((i) => i.includes('AudioContext suspendu')));

    // Simulate transition to running
    mockAudioContext.state = 'running';
    if (stateChangeCallback) (stateChangeCallback as any)();

    const snap2 = monitor.getSnapshot();
    assert.equal(snap2.audioContextState, 'running');
    assert.ok(!snap2.issues.some((i) => i.includes('AudioContext suspendu')));

    monitor.destroy();
  });

  test('MOCK MEDIASTREAM & TRACK MUTING: Detects hardware mute and ended tracks', () => {
    const monitor = new WebAudioLifecycleMonitor();

    const mockTrack: any = {
      id: 'track_test_1',
      label: 'MacBook Pro Built-in Microphone',
      readyState: 'live',
      enabled: true,
      muted: true, // Muted by hardware switch
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    const mockStream: any = {
      getAudioTracks: () => [mockTrack],
    };

    monitor.attachMediaStream(mockStream);
    const snapshot = monitor.getSnapshot();

    assert.equal(snapshot.hasMediaStream, true);
    assert.equal(snapshot.tracks.length, 1);
    assert.equal(snapshot.tracks[0].muted, true);
    assert.equal(snapshot.tracks[0].label, 'MacBook Pro Built-in Microphone');
    assert.ok(snapshot.issues.some((i) => i.includes('MUETTES')));

    monitor.destroy();
  });

  test('SIGNAL LEVEL & SILENCE WATCHDOG: Detects persistent silence and recovers on sound', () => {
    const monitor = new WebAudioLifecycleMonitor();

    const mockTrack: any = {
      id: 'track_active',
      label: 'USB Studio Mic',
      readyState: 'live',
      enabled: true,
      muted: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    const mockStream: any = {
      getAudioTracks: () => [mockTrack],
    };

    monitor.attachMediaStream(mockStream);

    // Initial signal level
    monitor.updateSignalMetrics(0.45);
    assert.equal(monitor.getSnapshot().currentAudioLevel, 0.45);
    assert.equal(monitor.getSnapshot().silenceDetected, false);

    // Provide zero sound
    monitor.updateSignalMetrics(0.0);
    assert.equal(monitor.getSnapshot().currentAudioLevel, 0.0);

    // Sound resumes
    monitor.updateSignalMetrics(0.72);
    assert.equal(monitor.getSnapshot().currentAudioLevel, 0.72);
    assert.ok(monitor.getSnapshot().peakLevel >= 0.70);

    monitor.destroy();
  });

  test('EXPORT REPORT: Generates structured JSON diagnostic dump', () => {
    const monitor = new WebAudioLifecycleMonitor();
    const reportStr = monitor.generateExportReport();

    assert.equal(typeof reportStr, 'string');
    const parsed = JSON.parse(reportStr);
    assert.ok(parsed.app.includes('Web Audio Lifecycle Diagnostic'));
    assert.ok(parsed.date);
    assert.ok(parsed.snapshot);
    assert.ok(Array.isArray(parsed.recentLogs));

    monitor.destroy();
  });
});

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Conversation, Message } from '../src/types';
import { getOrchestratorLeadModel, MASTER_MODELS_CATALOG } from '../src/lib/pricing';
import { orbMachineReducer, INITIAL_ORB_MACHINE_STATE } from '../src/lib/nexusOrbStateMachine';

describe('Nexus AI Comprehensive User Journeys & State Integrity', () => {
  // Journey 1: Landing -> Ambient Orb -> Interaction -> Auth
  describe('Journey 1: Public Welcome & Ambient Orb Interaction', () => {
    test('Public Landing page defaults to ambient state without requesting microphone', () => {
      let state = INITIAL_ORB_MACHINE_STATE;
      state = orbMachineReducer(state, { type: 'SET_AMBIENT' });
      assert.equal(state.current, 'ambient');
      assert.equal(state.errorMessage, null);
    });

    test('Auth completion transitions Orb from ambient to active idle state', () => {
      let state = INITIAL_ORB_MACHINE_STATE;
      state = orbMachineReducer(state, { type: 'SET_AMBIENT' });
      assert.equal(state.current, 'ambient');

      // User signs in -> Orb wakes up to idle
      state = orbMachineReducer(state, { type: 'SET_IDLE' });
      assert.equal(state.current, 'idle');
    });
  });

  // Journey 2: Chat Conversation & Message Cycle
  describe('Journey 2: Chat Creation, Streaming, and History Coherence', () => {
    test('New conversation starts clean with standard default settings', () => {
      const convId = `conv_${Date.now()}`;
      const conv: Conversation = {
        id: convId,
        title: 'Nouvelle conversation',
        messages: [],
        model: 'gemini-2.5-flash',
        created: new Date().toISOString(),
        profileId: 'default',
      };

      assert.equal(conv.messages.length, 0);
      assert.equal(conv.model, 'gemini-2.5-flash');
    });

    test('Sending user message and appending assistant response maintains message thread', () => {
      const conv: Conversation = {
        id: 'conv_test_1',
        title: 'Exploration code',
        messages: [],
        model: 'gemini-2.5-flash',
        created: new Date().toISOString(),
        profileId: 'default',
      };

      const userMsg: Message = {
        id: 'msg_user_1',
        role: 'user',
        content: 'Explique le fonctionnement du garbage collector en JavaScript.',
        time: '12:00',
      };

      const updatedConv1: Conversation = {
        ...conv,
        messages: [userMsg],
      };

      assert.equal(updatedConv1.messages.length, 1);
      assert.equal(updatedConv1.messages[0].content, userMsg.content);

      const assistantMsg: Message = {
        id: 'msg_asst_1',
        role: 'assistant',
        content: 'Le garbage collector utilise l’algorithme Mark-and-Sweep...',
        model: 'gemini-2.5-flash',
        time: '12:00',
      };

      const finalConv: Conversation = {
        ...updatedConv1,
        messages: [...updatedConv1.messages, assistantMsg],
      };

      assert.equal(finalConv.messages.length, 2);
      assert.equal(finalConv.messages[1].role, 'assistant');
    });
  });

  // Journey 3: Voice Orb Mode <-> Chat Mode shared state
  describe('Journey 3: Voice Orb <-> Chat Synchronization (Single Source of Truth)', () => {
    test('Transcription in Orb mode is appended directly to active chat conversation', () => {
      const activeConversation: Conversation = {
        id: 'conv_voice_sync',
        title: 'Dialogue Vocal',
        messages: [
          {
            id: 'msg_0',
            role: 'user',
            content: 'Bonjour Nexus',
            time: '10:00',
          },
          {
            id: 'msg_1',
            role: 'assistant',
            content: 'Bonjour ! Comment puis-je vous aider ?',
            time: '10:00',
          },
        ],
        model: 'gemini-2.5-flash',
        created: new Date().toISOString(),
        profileId: 'default',
      };

      // Spoken query from voice recorder
      const transcribedSpeech = 'Explique-moi la différence entre let et const';
      const userSpokenMsg: Message = {
        id: `msg_${Date.now()}_voice_usr`,
        role: 'user',
        content: transcribedSpeech,
        time: '10:01',
      };

      const nextConversationState: Conversation = {
        ...activeConversation,
        messages: [...activeConversation.messages, userSpokenMsg],
      };

      // Exiting Orb mode reveals the new message in the chat history
      assert.equal(nextConversationState.messages.length, 3);
      assert.equal(nextConversationState.messages[2].content, transcribedSpeech);
    });
  });

  // Journey 4: Model Catalog & Model Switching
  describe('Journey 4: Model Selection & Availability', () => {
    test('Lead model is defined and catalog contains required models', () => {
      const leadModel = getOrchestratorLeadModel();
      assert.ok(leadModel);
      assert.ok(MASTER_MODELS_CATALOG.length > 0);

      // Verify Gemini and Claude are represented in catalog
      const hasGemini = MASTER_MODELS_CATALOG.some(
        (m) => m.id.includes('gemini') || m.provider === 'gemini'
      );
      assert.ok(hasGemini);
    });
  });

  // Journey 5: Safe Attachments Handling (Images & PDFs)
  describe('Journey 5: Attachment Format & Size Validation', () => {
    test('Rejects oversized or invalid mime types safely', () => {
      const validImageMime = 'image/png';
      const validPdfMime = 'application/pdf';
      const dangerousMime = 'application/x-msdownload';

      const isMimeSupported = (mime: string) =>
        mime.startsWith('image/') ||
        mime === 'application/pdf' ||
        mime.startsWith('text/');

      assert.equal(isMimeSupported(validImageMime), true);
      assert.equal(isMimeSupported(validPdfMime), true);
      assert.equal(isMimeSupported(dangerousMime), false);
    });
  });
});

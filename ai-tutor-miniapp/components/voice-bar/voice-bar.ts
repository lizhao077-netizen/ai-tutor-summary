Component({
  properties: {
    isRecording: { type: Boolean, value: false },
    correcting: { type: Boolean, value: false },
    hasInput: { type: Boolean, value: false },
  },
  methods: {
    onVoice() {
      if (this.data.isRecording) {
        this.triggerEvent("voicestop");
      } else {
        this.triggerEvent("voicestart");
      }
    },
    onCorrect() {
      if (!this.data.hasInput || this.data.correcting) return;
      this.triggerEvent("correct");
    },
  },
});

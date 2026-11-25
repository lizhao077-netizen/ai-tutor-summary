Component({
  properties: {
    message: { type: String, value: "" },
    visible: { type: Boolean, value: false },
    duration: { type: Number, value: 2500 },
  },
  observers: {
    visible(val: boolean) {
      if (val && this.data.message) {
        setTimeout(() => {
          this.triggerEvent("close");
        }, this.data.duration);
      }
    },
  },
});

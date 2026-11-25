Component({
  properties: {
    subject: { type: String, value: "" },
    studentNames: { type: String, value: "" },
  },
  methods: {
    onTap() {
      this.triggerEvent("manage");
    },
  },
});

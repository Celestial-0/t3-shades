export const agentSkills = [
  {
    id: "create-a-shade",
    name: "create-t3-shade",
    title: "Create a Shade",
    description:
      "Turn an image into a personal T3 Code theme, then refine the palette with your agent.",
    input: "An image, attachment or direct image URL",
    output: "Theme JSON and matching background artwork",
    prompt: "$create-t3-shade /path/to/wallpaper.png",
    guide: "/install/",
    guideLabel: "Read the install guide",
  },
  {
    id: "contribute-a-shade",
    name: "contribute-t3-shade",
    title: "Contribute a Shade",
    description:
      "Prepare an existing theme as a complete Shade bundle for maintainer review.",
    input: "An existing theme’s name, ID or source path",
    output: "A validated Shade bundle and local PR draft",
    prompt: '$contribute-t3-shade "My Shade"',
    guide: "/contribute/",
    guideLabel: "Read the contribution guide",
  },
] as const

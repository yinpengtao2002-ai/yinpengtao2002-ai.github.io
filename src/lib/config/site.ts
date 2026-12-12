// Type-only import keeps this module loadable by `node --test` (the assistant prompt reads it).
import type { SiteConfig } from "../types.ts";

export const siteConfig: SiteConfig = {
    name: "Lucas Yin",
    title: "Lucas Yin | Personal Portfolio",
    description: "我们需要的是对技术有极致热情的人，而不是习惯用经验找答案的人",
    subtitle: "Yinpengtao • 殷鹏焘",
    author: {
        name: "Lucas Yin",
        chineseName: "殷鹏焘",
        pinyinName: "Yinpengtao",
    },
    links: {
        github: "https://github.com/yinpengtao2002-ai",
        email: "yinpengtao2002@gmail.com",
        phone: "15140319603",
    },
};

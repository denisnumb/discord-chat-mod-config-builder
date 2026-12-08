# Discord & Chat Images Config Builder

Create or edit [Discord & Chat Images](https://github.com/denisnumb/discord-chat-mod) configuration files in your browser. The editor supports only latest mod version.

**[Open Config Builder](https://denisnumb.github.io/discord-chat-mod-config-builder/)**

## Get started

1. Choose **Quick setup** to connect Minecraft to Discord, **Full setup** to edit any setting, or **Import** to open an existing TOML file.
2. Configure your settings. Full setup lets you choose Discord channels, manage role permissions, and preview how messages will look in Minecraft and Discord.
3. Review any warnings and export the file you changed. Save it in the appropriate `config/` folder for your Minecraft installation or server, then restart Minecraft or the server.

| File | Settings |
| --- | --- |
| `discord_chat_mod-common.toml` | Discord bot, channels, server features, and message styles |
| `discord_chat_mod-client.toml` | Client options such as chat history and image controls |

> [!NOTE]
> Configuration files are processed in your browser. The editor does not keep your bot token or proxy password in browser storage. Exported files can contain these credentials, so keep them private.

For help setting up the bot or choosing configuration options, see the [Discord & Chat Images Wiki](https://github.com/denisnumb/discord-chat-mod/wiki).

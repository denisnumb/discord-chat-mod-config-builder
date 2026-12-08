import { useState } from 'react';
import { toHex } from '../../core';
import type { DiscordEmbed, DiscordMessageBody } from '../../preview/discordTemplate';
import type { DiscordSender } from '../../preview/engine';
import { useT } from '../useT';
import { DiscordMarkdown } from './discordMarkdown';

const DEFAULT_EMBED_COLOR = 0x3b3b41; // ColorUtils.Color.DISCORD_DEFAULT_COLOR

function Img({ src, className, alt = '' }: { src?: string; className: string; alt?: string }) {
  // remember WHICH url failed, so a new url gets a fresh attempt
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  if (!src) return null;
  if (brokenSrc === src) return <span className={`${className} dc-img-missing`} title={src} />;
  return <img className={className} src={src} alt={alt} referrerPolicy="no-referrer" onError={() => setBrokenSrc(src)} />;
}

function Embed({ embed }: { embed: DiscordEmbed }) {
  const color = embed.color !== undefined ? toHex(embed.color) : toHex(DEFAULT_EMBED_COLOR);
  const ts = embed.timestamp ? new Date(embed.timestamp) : null;
  const time = ts && !Number.isNaN(ts.getTime()) ? ts : null;
  return (
    <div className={`dc-embed${embed.fields && embed.fields.length > 0 ? ' has-fields' : ''}`} style={{ borderLeftColor: color }}>
      <div className="dc-embed-main">
        {embed.author?.name && (
          <div className="dc-embed-author">
            <Img src={embed.author.icon_url} className="dc-author-icon" />
            {embed.author.url ? <a href={embed.author.url} target="_blank" rel="noreferrer noopener">{embed.author.name}</a> : embed.author.name}
          </div>
        )}
        {embed.title && (
          <div className="dc-embed-title">
            {embed.url ? <a href={embed.url} className="dc-link" target="_blank" rel="noreferrer noopener"><DiscordMarkdown text={embed.title} links={false} /></a> : <DiscordMarkdown text={embed.title} links={false} />}
          </div>
        )}
        {embed.description && <div className="dc-embed-desc"><DiscordMarkdown text={embed.description} /></div>}
        {embed.fields && embed.fields.length > 0 && (
          <div className="dc-fields">
            {embed.fields.map((f, i) => (
              <div key={i} className={`dc-field${f.inline ? ' is-inline' : ''}`}>
                <div className="dc-field-name"><DiscordMarkdown text={f.name ?? ''} links={false} /></div>
                <div className="dc-field-value"><DiscordMarkdown text={f.value ?? ''} /></div>
              </div>
            ))}
          </div>
        )}
        {embed.image?.url && <Img src={embed.image.url} className="dc-embed-image" />}
        {(embed.footer?.text || time) && (
          <div className="dc-embed-footer">
            <Img src={embed.footer?.icon_url} className="dc-footer-icon" />
            <span>{[embed.footer?.text, time ? time.toLocaleString() : null].filter(Boolean).join(' • ')}</span>
          </div>
        )}
      </div>
      {embed.thumbnail?.url && <Img src={embed.thumbnail.url} className="dc-embed-thumb" />}
    </div>
  );
}

/** A Discord message in the dark theme: sender, content, embeds. */
export function DiscordMessage({ sender, body, now }: { sender: DiscordSender; body: DiscordMessageBody; now: Date }) {
  const t = useT();
  const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const attachments = body.attachments ?? [];
  const empty = !body.content && body.embeds.length === 0 && attachments.length === 0;
  return (
    <div className="dc-msg">
      <div className="dc-avatar">
        {sender.avatarUrl ? <Img src={sender.avatarUrl} className="dc-avatar-img" /> : <span className="dc-avatar-fallback" aria-hidden="true">{sender.name.slice(0, 1).toUpperCase()}</span>}
      </div>
      <div className="dc-body">
        <div className="dc-head">
          <span className="dc-name">{sender.name}</span>
          {sender.bot && <span className="dc-bot">{t('dc.appTag')}</span>}
          <span className="dc-time">{time}</span>
        </div>
        {body.content && <div className="dc-content"><DiscordMarkdown text={body.content} /></div>}
        {body.embeds.map((e, i) => <Embed key={i} embed={e} />)}
        {attachments.map((a, i) => <Img key={i} src={a} className="dc-attachment" />)}
        {empty && <div className="dc-empty">∅</div>}
      </div>
    </div>
  );
}

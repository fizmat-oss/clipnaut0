import { Component, useEffect, useState } from 'react';
import { api } from './api.js';
import { MessageSquarePlus, Search, TrendingUp, Eye, Type, PenLine, ImagePlus, Mic, Upload as UploadIcon, Settings as SettingsIcon, ChevronDown, Scissors, ChartLine, Telescope, RectangleHorizontal, ChartColumn, House, SquareSplitVertical, CalendarClock, Clapperboard, Music as MusicIcon, CalendarDays, Trophy, HardDrive, Menu, X, Radar } from 'lucide-react';
import Keywords from './pages/Keywords.jsx';
import Coach from './pages/Coach.jsx';
import Titles from './pages/Titles.jsx';
import AiTools from './pages/AiTools.jsx';
import Thumbnails from './pages/Thumbnails.jsx';
import Outliers from './pages/Outliers.jsx';
import Channel from './pages/Channel.jsx';
import Upload from './pages/Upload.jsx';
import Settings from './pages/Settings.jsx';
import Voices from './pages/Voices.jsx';
import Research from './pages/Research.jsx';
import Optimize from './pages/Optimize.jsx';
import Home from './pages/Home.jsx';
import AutoPost from './pages/AutoPost.jsx';
import SplitVideos from './pages/SplitVideos.jsx';
import Analytics from './pages/Analytics.jsx';
import Banners from './pages/Banners.jsx';
import Shorts from './pages/Shorts.jsx';
import Studio from './pages/Studio.jsx';
import Music from './pages/Music.jsx';
import Calendar from './pages/Calendar.jsx';
import Results from './pages/Results.jsx';
import Storage from './pages/Storage.jsx';
import Trends from './pages/Trends.jsx';
import Palette from './Palette.jsx';

// [id, label, component, icon, group]; pages with their own hero heading set hideTitle.
const PAGES = [
  ['home', 'Home', Home, House, 'main', true],
  ['coach', 'New chat', Coach, MessageSquarePlus, 'main', true],
  ['optimize', 'Optimize', Optimize, ChartLine, 'main'],
  ['research', 'Research', Research, Telescope, 'main'],
  ['keywords', 'Keyword research', Keywords, Search, 'main'],
  ['outliers', 'Outliers', Outliers, TrendingUp, 'main'],
  ['channel', 'Channel analyzer', Channel, Eye, 'main'],
  ['trends', 'Trend radar', Trends, Radar, 'main'],
  ['studio', 'AI video studio', Studio, Clapperboard, 'main'],
  ['shorts', 'Shorts maker', Shorts, Scissors, 'main'],
  ['banners', 'Banners', Banners, RectangleHorizontal, 'main'],
  ['split', 'Split videos', SplitVideos, SquareSplitVertical, 'main'],
  ['titles', 'Title scorer', Titles, Type, 'more'],
  ['ai-tools', 'AI writer', AiTools, PenLine, 'more'],
  ['thumbnails', 'Thumbnails', Thumbnails, ImagePlus, 'more'],
  ['music', 'Music', Music, MusicIcon, 'more'],
  ['voices', 'Voice cloning', Voices, Mic, 'more'],
  ['storage', 'Storage', Storage, HardDrive, 'more'],
  ['upload', 'Post video', Upload, UploadIcon, 'main'],
  ['autopost', 'Auto post', AutoPost, CalendarClock, 'main'],
  ['calendar', 'Calendar', Calendar, CalendarDays, 'main'],
  ['results', 'Results', Results, Trophy, 'main'],
  ['analytics', 'Analytics', Analytics, ChartColumn, 'main'],
  ['settings', 'Settings', Settings, SettingsIcon, 'bottom'],
];

// The bottom menu on phones.
const TABS = [['home', 'Home', House], ['studio', 'Create', Clapperboard], ['autopost', 'Auto post', CalendarClock], ['results', 'Results', Trophy]];

// A page that crashes shows what went wrong instead of a blank screen; the menu keeps working.
class Guard extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() { return this.state.error ? <p className="error" role="alert">This page hit a problem: {this.state.error.message} <button type="button" className="secondary small" onClick={() => location.reload()}>Reload</button></p> : this.props.children; }
}

// Hash routes like #/titles?x=1 so links survive reloads without a router library.
const readRoute = () => {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return { page: PAGES.some(([id]) => id === path) ? path : 'home', params: new URLSearchParams(query) };
};

export default function App() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  const [accounts, setAccounts] = useState({ list: [], id: null });
  useEffect(() => {
    const load = () => api('/api/settings').then((s) => setAccounts({ list: s.youtubeAccounts, id: s.youtubeChannel?.id }), () => {}); // the pages report errors
    load();
    addEventListener('accounts', load);
    return () => removeEventListener('accounts', load);
  }, []);
  async function switchTo(id) {
    if (route.page === 'optimize' && !confirm('Unsaved changes on this page will be lost. Switch channel?')) return;
    try { await api('/api/youtube/active', { body: { id } }); } catch (e) { alert(e.message); return; }
    if (route.page === 'optimize') location.hash = '#/optimize'; // an open video belongs to the old channel
    setAccounts((a) => ({ ...a, id }));
  }
  const [, title, Page, , , hideTitle] = PAGES.find(([id]) => id === route.page);
  const [menu, setMenu] = useState(false); // the full menu on phones
  useEffect(() => setMenu(false), [route.page]);

  const link = ([id, label, , Icon]) => (
    <a key={id} href={`#/${id}`} aria-current={route.page === id ? 'page' : undefined}>
      <Icon size={18} aria-hidden="true" />{label}
    </a>
  );

  return (
    <div className={`layout ${menu ? 'menu-open' : ''}`}>
      <Palette pages={PAGES} />
      <header className="topbar">
        <a className="brand" href="#/home"><img className="logo" src="/logo.svg" alt="" width="30" height="30" />Clipnaut</a>
        <button className="icon-btn" aria-label="Search" onClick={() => dispatchEvent(new Event('palette'))}><Search size={20} aria-hidden="true" /></button>
      </header>
      <nav id="menu" aria-label="Main">
        <a className="brand" href="#/home"><img className="logo" src="/logo.svg" alt="" width="30" height="30" />Clipnaut</a>
        <button className="search-open" onClick={() => dispatchEvent(new Event('palette'))}><Search size={16} aria-hidden="true" /> Search <kbd>Ctrl K</kbd></button>
        {accounts.list.length > 1 && (
          <label className="account-pick"><span className="sr-only">YouTube channel</span>
            <select value={accounts.id} onChange={(e) => switchTo(e.target.value)}>{accounts.list.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select>
          </label>
        )}
        {PAGES.filter((p) => p[4] === 'main').map(link)}
        <div className="nav-group">More tools <ChevronDown size={14} aria-hidden="true" /></div>
        {PAGES.filter((p) => p[4] === 'more').map(link)}
        <div className="nav-bottom">{PAGES.filter((p) => p[4] === 'bottom').map(link)}</div>
      </nav>
      <main key={route.page} className="page">
        {hideTitle ? <h1 className="sr-only">{title}</h1> : <h1>{title}</h1>}
        <Guard><Page key={route.page + route.params + (['home', 'optimize', 'analytics', 'research', 'channel'].includes(route.page) ? accounts.id : '')} params={route.params} /></Guard>
      </main>
      <div className="tabbar" role="navigation" aria-label="Quick">
        {TABS.map(([id, label, Icon]) => <a key={id} href={`#/${id}`} aria-current={route.page === id && !menu ? 'page' : undefined}><Icon size={21} aria-hidden="true" />{label}</a>)}
        <button className="icon-btn" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>{menu ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}{menu ? 'Close' : 'More'}</button>
      </div>
    </div>
  );
}

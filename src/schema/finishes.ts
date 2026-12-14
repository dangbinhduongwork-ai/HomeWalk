export type Finish =
  | 'paint'
  | 'brick'
  | 'wood'
  | 'tile'
  | 'grip'
  | 'stone'
  | 'concrete';

export const DEFAULT_FINISH_COLORS: Record<Finish, string> = {
  paint: '#f2eade',
  brick: '#b4654a',
  wood: '#bf8859',
  tile: '#d8cec0',
  grip: '#9eaaa5',
  stone: '#f2f0ea',
  concrete: '#929c9c',
};

export function finishFor(name: string | undefined, fallback: Finish): Finish {
  switch (name?.trim().toLowerCase()) {
    case 'paint':
    case 'son':
    case 'thach-cao':
      return 'paint';
    case 'brick':
    case 'gach-tran':
    case 'gach-moc':
      return 'brick';
    case 'wood':
    case 'go':
    case 'mai-tre':
      return 'wood';
    case 'tile':
    case 'gach-men':
      return 'tile';
    case 'gach-chong-truot':
      return 'grip';
    case 'stone':
    case 'da':
    case 'marble':
      return 'stone';
    case 'concrete':
    case 'be-tong':
      return 'concrete';
    default:
      return fallback;
  }
}

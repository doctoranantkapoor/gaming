import type { WeaponId } from './sim';

/** Picture of a gun (rendered from its 3D model): colour for menus, white for the battle HUD. */
export const gunPic = (id: WeaponId, white = false) => `${import.meta.env.BASE_URL}titan/guns/${id}${white ? '-w' : ''}.webp`;

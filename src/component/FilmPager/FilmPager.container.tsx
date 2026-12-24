import { useIsTV } from 'Context/ConfigContext';

import FilmPagerComponent from './FilmPager.component';
import FilmPagerComponentTV from './FilmPager.component.atv';
import { FilmPagerContainerProps } from './FilmPager.type';

export function FilmPagerContainer(props: FilmPagerContainerProps) {
  const { pagerItems } = props;
  const isTV = useIsTV();

  const key = JSON.stringify(pagerItems.map(({ menuItem }) => menuItem.id));

  return isTV
    ? <FilmPagerComponentTV key={ key } { ...props } />
    : <FilmPagerComponent key={ key } { ...props } />;
}

export default FilmPagerContainer;

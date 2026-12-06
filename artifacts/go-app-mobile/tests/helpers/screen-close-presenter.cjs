// Presenter tests replace only native gesture rendering; gesture integration tests use the real shared surface.
const life=require('./react-lifecycle.cjs');
module.exports=function presenterImports(native){const context=life.evaluate('components/ui/GoScreenLayerContext.tsx');return {'./GoScreenLayerContext':context,'./GoNavigationHand':{GoNavigationHand:life.React.createContext('right')},'./GoScreenCloseSurface':{GoScreenCloseSurface:({as:Root=native.View,children,...props})=>life.React.createElement(Root,props,children)}};};

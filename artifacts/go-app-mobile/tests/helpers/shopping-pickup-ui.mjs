import * as contract from '../../../../lib/api-zod/src/pickup.ts';
import {loadTs} from '../../../api-server/tests/helpers/pickup-fixture.mjs';

/** Execute real Shopping → pickup components. External calls fail loudly; no simulated sending. */
export function shoppingPickupImports(h,native,f,scope,calls,navigationImports,globals){
 const data=loadTs(new URL('../../data/pickup.ts',import.meta.url),{
  '@react-native-async-storage/async-storage':f.disk.storage,
  './booking':{supabaseApiRequest:async()=>{calls.push(['pickup-network']);throw Error('NO PICKUP NETWORK IN REHEARSAL');}},
  '@/lib/authSession':{readAuthSession:async()=>({user:{id:scope.userId}})},
 });
 const preview=h.load('data/pickupPreview.ts');
 const adapter=h.load('lib/shoppingPickup.ts',{'@workspace/api-zod':contract});
 const hand=navigationImports['@/components/ui/GoNavigationHand']??h.load('components/ui/GoNavigationHand.tsx');
 const imports={'react-native':native,'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:20,left:0,right:0})},
  '@workspace/api-zod':contract,'@/data/pickup':data,'@/data/pickupPreview':preview,'@/lib/shoppingPickup':adapter,
  '@/components/ui/GoNavigationHand':hand,'@/components/ui/GoPressable':{GoPressable:native.TouchableOpacity},
  '@/components/ui/GoNavigationFloating':{GoNavigationFloating:({children})=>h.React.createElement(native.View,null,children)},
  '@/components/ui/GoCloseButton':{GoCloseButton:native.TouchableOpacity},
  '@/components/ui/GoScreenCloseSurface':{GoScreenCloseSurface:({as:Root=native.View,...props})=>h.React.createElement(Root,props)},
  '@/lib/authSession':{readAuthSession:async()=>({user:{id:scope.userId}})},...navigationImports,
 };
 const order=h.load('components/booking/PickupOrderCard.tsx',imports,globals);
 // This navigation rehearsal has no quoted catalogue products; selector behaviour
 // is exercised by pickup-catalog-selection.test.mjs with the real component.
 const pickup=h.load('components/booking/PickupScreen.tsx',{...imports,'./PickupOrderCard':order,'./PickupCatalogSelection':{PickupCatalogSelection:()=>null}},globals);
 const flow=h.load('components/notes/ShoppingPickupFlow.tsx',{...imports,'@/components/booking/PickupScreen':pickup},globals);
 return{'./ShoppingPickupFlow':flow};
}

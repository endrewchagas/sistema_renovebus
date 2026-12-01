import {rolldown} from 'rolldown';
const bundle=await rolldown({input:'scripts/live-validation.js'});
await bundle.write({file:'dist-apps-script/Validacao.runtime.js',format:'iife',name:'RenoveBusValidation',minify:false});

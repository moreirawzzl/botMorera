const {execute}=require('../../arquivos/js/chamada')
module.exports={name:'chamadadel',description:'Remove um membro da chamada do grupo',category:'admin',async execute(c){return execute(c,'del')}}

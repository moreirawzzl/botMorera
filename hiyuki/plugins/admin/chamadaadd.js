const {execute}=require('../../arquivos/js/chamada')
module.exports={name:'chamadaadd',description:'Cadastra apelido na chamada do grupo',category:'admin',async execute(c){return execute(c,'add')}}

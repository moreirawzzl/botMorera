const {execute}=require('../../arquivos/js/chamada')
module.exports={name:'chamada',description:'Lista e marca os membros cadastrados na chamada',category:'admin',async execute(c){return execute(c,'list')}}

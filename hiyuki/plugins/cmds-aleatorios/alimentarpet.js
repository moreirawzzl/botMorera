const game=require('../../arquivos/js/paneleiro-pets')
module.exports={name:'alimentarpet',description:"Alimente o pet para evitar que ele morra de fome.",aliases:[],execute:c=>game.execute(c,'feed')}

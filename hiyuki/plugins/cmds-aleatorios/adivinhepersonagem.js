const game=require('../../arquivos/js/paneleiro-personagens')
module.exports={name:'adivinhepersonagem',description:"Radar de personagens: pense em uma personalidade e responda sim/não.",aliases:['akinator'],execute:c=>game.execute(c)}
